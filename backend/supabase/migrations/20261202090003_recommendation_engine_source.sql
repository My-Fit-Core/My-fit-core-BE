-- 2026-12-02: 추천 점수 계산을 AI 서버(/v1/recommend)에 맡긴다. 실제로 결과를 만든 엔진은 AI 호출 뒤에 정해진다.
-- 예약(begin_my_recommendation) 때 적은 engine_version·rules_version을 확정(store_recommendation) 때 실제 값으로 바꿀 수 있게 한다.
-- 새 인자는 기본값 null(= 예약 값 유지)이라 기존 호출은 그대로 동작한다. 본문은 202610010002와 같고 위 두 인자만 더했다.
drop function public.store_recommendation(uuid,uuid,uuid,boolean,jsonb,jsonb);

create function public.store_recommendation(
 p_request_id uuid,p_reservation_token uuid,p_weather_snapshot_id uuid,p_weather_was_stale boolean,p_shortfall_reasons jsonb,p_outfits jsonb,
 p_engine_version text default null,p_rules_version text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare request public.recommendation_requests; weather public.weather_snapshots; outfit jsonb; item jsonb;
 outfit_id uuid; outfit_count integer; item_count integer; score jsonb; rank_value integer; pref_snapshot jsonb; result_fingerprint text;
 locked record; garment_set text; seen_sets text[]:='{}';
begin
 if p_request_id is null or p_reservation_token is null or p_weather_snapshot_id is null or p_weather_was_stale is null
 or jsonb_typeof(p_shortfall_reasons) is distinct from 'array' or jsonb_typeof(p_outfits) is distinct from 'array'
 or (p_engine_version is not null and length(p_engine_version) not between 1 and 100)
 or (p_rules_version is not null and length(p_rules_version) not between 1 and 100)
 then raise exception 'invalid_recommendation' using errcode='22023'; end if;
 result_fingerprint:=md5(p_weather_snapshot_id::text||':'||p_weather_was_stale::text||':'||p_shortfall_reasons::text||':'||p_outfits::text);
 select * into request from public.recommendation_requests where id=p_request_id for update;
 if not found then raise exception 'recommendation_not_found' using errcode='P0002'; end if;
 if request.status<>'pending' then
  if request.status in ('ready','insufficient_wardrobe') then
   if request.result_hash is distinct from result_fingerprint then raise exception 'recommendation_result_conflict' using errcode='P0001'; end if;
   return jsonb_build_object('recommendation_id',request.id,'status',request.status,'replayed',true);
  end if;
  raise exception 'recommendation_not_finalizable' using errcode='P0001';
 end if;
 if request.reservation_token is distinct from p_reservation_token or request.reservation_lease_expires_at<=now()
 then raise exception 'stale_recommendation_reservation' using errcode='P0001'; end if;
 select * into weather from public.weather_snapshots where id=p_weather_snapshot_id;
 if not found then raise exception 'weather_not_found' using errcode='P0002'; end if;
 if weather.grid_x is distinct from request.weather_grid_x or weather.grid_y is distinct from request.weather_grid_y
 or weather.valid_at is distinct from request.weather_valid_at or weather.source<>'kma_short_term'
 or weather.issued_at>now() or weather.fetched_at>now()+interval '1 minute' or weather.fetched_at<now()-interval '3 hours'
 or (p_weather_was_stale is distinct from (weather.fetched_at<now()-interval '10 minutes'))
 then raise exception 'weather_snapshot_not_eligible' using errcode='P0001'; end if;
 outfit_count:=jsonb_array_length(p_outfits);
 if outfit_count>request.requested_count or outfit_count>3 then raise exception 'invalid_outfit_count' using errcode='22023'; end if;
 if outfit_count=0 and jsonb_array_length(p_shortfall_reasons)<1 then raise exception 'shortfall_reason_required' using errcode='22023'; end if;
 if exists(select 1 from jsonb_array_elements(p_shortfall_reasons) x where jsonb_typeof(x)<>'string' or length(x#>>'{}') not between 1 and 300)
 then raise exception 'invalid_shortfall_reason' using errcode='22023'; end if;
 if outfit_count>0 and (select count(distinct (value->>'rank')::integer) from jsonb_array_elements(p_outfits))<>outfit_count
 then raise exception 'duplicate_outfit_rank' using errcode='22023'; end if;
 for outfit in select value from jsonb_array_elements(p_outfits) order by (value->>'rank')::integer loop
  if jsonb_typeof(outfit) is distinct from 'object' or coalesce(outfit->>'rank','')!~'^[1-3]$'
  or (outfit->>'rank')::integer>outfit_count or jsonb_typeof(outfit->'scores') is distinct from 'object'
  or jsonb_typeof(outfit->'reason_facts') is distinct from 'array' or jsonb_typeof(outfit->'items') is distinct from 'array'
  or outfit->>'explanation_source' not in ('template','llm')
  or (outfit?'explanation' and jsonb_typeof(outfit->'explanation') not in ('string','null'))
  or length(coalesce(outfit->>'explanation',''))>1000 then raise exception 'invalid_outfit' using errcode='22023'; end if;
  rank_value:=(outfit->>'rank')::integer; score:=outfit->'scores';
  if score-array['weather','tpo','aesthetic','harmony']::text[]<>'{}'::jsonb
  or not(score?'weather' and score?'tpo' and score?'aesthetic' and score?'harmony')
  or jsonb_typeof(score->'weather')<>'number' or (score->>'weather')::numeric not between 0 and 1
  or jsonb_typeof(score->'aesthetic')<>'number' or (score->>'aesthetic')::numeric not between 0 and 1
  or jsonb_typeof(score->'harmony')<>'number' or (score->>'harmony')::numeric not between 0 and 1
  or jsonb_typeof(score->'tpo') is distinct from 'null'
  or exists(select 1 from jsonb_array_elements(outfit->'reason_facts') x where jsonb_typeof(x)<>'string' or length(x#>>'{}') not between 1 and 300)
  then raise exception 'invalid_outfit_scores' using errcode='22023'; end if;
  item_count:=jsonb_array_length(outfit->'items');
  if item_count not between 1 and 10
  or (select count(distinct value->>'garment_id') from jsonb_array_elements(outfit->'items'))<>item_count
  then raise exception 'invalid_outfit_items' using errcode='22023'; end if;
  select string_agg(value->>'garment_id',',' order by value->>'garment_id') into garment_set
   from jsonb_array_elements(outfit->'items');
  if garment_set=any(seen_sets) then raise exception 'duplicate_outfit_garment_set' using errcode='22023'; end if;
  seen_sets:=array_append(seen_sets,garment_set);
  for item in select value from jsonb_array_elements(outfit->'items') order by value->>'garment_id' loop
   if coalesce(item->>'garment_id','')!~'^[0-9a-fA-F-]{36}$' or coalesce(item->>'slot','')='' or length(item->>'slot')>40
   then raise exception 'invalid_outfit_items' using errcode='22023'; end if;
   select g.deleted_at as garment_deleted_at,a.verified_at as asset_verified_at,a.deleted_at as asset_deleted_at into locked
    from public.garments g join public.garment_assets a on a.id=g.asset_id and a.user_id=g.user_id
    where g.id=(item->>'garment_id')::uuid and g.user_id=request.user_id order by g.id for update of g,a;
   if not found or locked.garment_deleted_at is not null or locked.asset_verified_at is null or locked.asset_deleted_at is not null
   then raise exception 'garment_unavailable' using errcode='P0001'; end if;
  end loop;
 end loop;
 select coalesce(jsonb_agg(jsonb_build_object('aesthetic_id',aesthetic_id,'weight',weight) order by aesthetic_id),'[]'::jsonb)
 into pref_snapshot from public.user_aesthetic_preferences where user_id=request.user_id;
 update public.recommendation_requests set weather_snapshot_id=weather.id,weather_was_stale=p_weather_was_stale,
  status=case when outfit_count=0 then 'insufficient_wardrobe' else 'ready' end,
  preference_snapshot=pref_snapshot,shortfall_reasons=p_shortfall_reasons,result_hash=result_fingerprint,
  engine_version=coalesce(p_engine_version,engine_version),rules_version=coalesce(p_rules_version,rules_version),
  reservation_token=null,reservation_lease_expires_at=null where id=request.id;
 for outfit in select value from jsonb_array_elements(p_outfits) order by (value->>'rank')::integer loop
  insert into public.outfit_recommendations(user_id,request_id,rank,scores,reason_facts,explanation,explanation_source)
  values(request.user_id,request.id,(outfit->>'rank')::integer,outfit->'scores',outfit->'reason_facts',outfit->>'explanation',outfit->>'explanation_source')
  returning id into outfit_id;
  for item in select value from jsonb_array_elements(outfit->'items') loop
   insert into public.outfit_items(user_id,outfit_id,garment_id,slot)
   values(request.user_id,outfit_id,(item->>'garment_id')::uuid,item->>'slot');
  end loop;
 end loop;
 return jsonb_build_object('recommendation_id',request.id,
  'status',case when outfit_count=0 then 'insufficient_wardrobe' else 'ready' end,'replayed',false);
end $$;


revoke all on function public.store_recommendation(uuid,uuid,uuid,boolean,jsonb,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.store_recommendation(uuid,uuid,uuid,boolean,jsonb,jsonb,text,text) to service_role;
