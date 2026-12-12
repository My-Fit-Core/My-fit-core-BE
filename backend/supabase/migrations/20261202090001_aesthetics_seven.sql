-- 2026-12-02 사용자 결정: 추구미 7종. 번호(style_id)는 AI 저장소 configs/style_ids.yaml이 정본이다.
-- 1 minimal, 2 casual, 3 feminine, 4 street, 5 y2k_vintage, 6 office_classic, 7 bohemian.
-- style_id는 AI 계약에서 바뀌지 않는 번호다. code·label은 바뀔 수 있다. 기존 migration은 고치지 않는다.
-- 기존 5종 이관(기본안, 사용자·PM 확인 대기): y2k와 vintage_layered(구 grunge)를 y2k_vintage 하나로 합친다.
-- y2k 행의 UUID를 남기고, vintage_layered를 가리키는 참조를 그 UUID로 옮긴 뒤 vintage_layered 행은 비활성으로 둔다(삭제하지 않음).

alter table public.aesthetics add column style_id smallint;
alter table public.aesthetics add constraint aesthetics_style_id_range check(style_id between 1 and 7);
alter table public.aesthetics add constraint aesthetics_style_id_key unique(style_id);

-- 추구미 하나(p_from)의 모든 참조를 다른 추구미(p_to)로 옮긴다. 마이그레이션과 SQL 테스트에서만 쓴다.
-- 사용자 선호: 둘 다 가진 사용자는 한 행으로 합친다. 둘 중 하나가 main이면 main, weight는 큰 값.
--   메인 1 + 보조 0~2 불변조건(aesthetic_roles_valid)과 보조 weight <= 메인 weight를 그대로 지킨다.
-- 옷 점수: 같은 옷에 둘 다 있으면 큰 점수를 남긴다. 피드 연결 스냅샷의 점수 jsonb 키도 같은 규칙으로 옮긴다.
-- 미확정 초안의 AI 점수 배열(raw_prediction.aesthetic_scores)의 aesthetic_id도 옮긴다.
-- 저장된 추천의 preference_snapshot은 당시 기록이므로 바꾸지 않는다.
create function public.g12_merge_aesthetic(p_from uuid,p_to uuid) returns void
language plpgsql set search_path='' as $$
declare r record; kept public.user_aesthetic_preferences;
begin
 if p_from is null or p_to is null or p_from=p_to then raise exception 'invalid_aesthetic_merge' using errcode='22023'; end if;
 for r in select user_id,role,weight from public.user_aesthetic_preferences where aesthetic_id=p_from order by user_id for update loop
  select * into kept from public.user_aesthetic_preferences where user_id=r.user_id and aesthetic_id=p_to for update;
  delete from public.user_aesthetic_preferences where user_id=r.user_id and aesthetic_id=p_from;
  if kept.user_id is not null then
   update public.user_aesthetic_preferences
    set role=case when r.role='main' or kept.role='main' then 'main' else 'sub' end,weight=greatest(r.weight,kept.weight)
    where user_id=r.user_id and aesthetic_id=p_to;
  else
   insert into public.user_aesthetic_preferences(user_id,aesthetic_id,weight,role) values(r.user_id,p_to,r.weight,r.role);
  end if;
  kept:=null;
 end loop;
 update public.garment_aesthetic_scores t set score=greatest(t.score,f.score)
  from public.garment_aesthetic_scores f where f.garment_id=t.garment_id and f.aesthetic_id=p_from and t.aesthetic_id=p_to;
 delete from public.garment_aesthetic_scores f where f.aesthetic_id=p_from
  and exists(select 1 from public.garment_aesthetic_scores t where t.garment_id=f.garment_id and t.aesthetic_id=p_to);
 update public.garment_aesthetic_scores set aesthetic_id=p_to where aesthetic_id=p_from;
 update public.feed_posts set aesthetic_id=p_to where aesthetic_id=p_from;
 update public.ootd_entries set aesthetic_id=p_to where aesthetic_id=p_from;
 update public.recommendation_requests set selected_aesthetic_id=p_to where selected_aesthetic_id=p_from;
 update public.feed_post_items set aesthetic_scores=(aesthetic_scores-p_from::text)||jsonb_build_object(p_to::text,
   greatest((aesthetic_scores->>p_from::text)::numeric,coalesce((aesthetic_scores->>p_to::text)::numeric,0)))
  where aesthetic_scores?p_from::text and jsonb_typeof(aesthetic_scores->p_from::text)='number'
  and (not aesthetic_scores?p_to::text or jsonb_typeof(aesthetic_scores->p_to::text)='number');
 update public.garment_drafts d set raw_prediction=jsonb_set(d.raw_prediction,'{aesthetic_scores}',(
   select jsonb_agg(case when jsonb_typeof(e)='object' and lower(coalesce(e->>'aesthetic_id',''))=p_from::text
    then e||jsonb_build_object('aesthetic_id',p_to::text) else e end order by o)
   from jsonb_array_elements(d.raw_prediction->'aesthetic_scores') with ordinality x(e,o)))
  where jsonb_typeof(d.raw_prediction->'aesthetic_scores')='array' and exists(
   select 1 from jsonb_array_elements(d.raw_prediction->'aesthetic_scores') e
   where jsonb_typeof(e)='object' and lower(coalesce(e->>'aesthetic_id',''))=p_from::text);
end $$;
revoke all on function public.g12_merge_aesthetic(uuid,uuid) from public,anon,authenticated;

do $$
declare y2k_id uuid; vintage_id uuid;
begin
 select id into y2k_id from public.aesthetics where code='y2k';
 select id into vintage_id from public.aesthetics where code in ('vintage_layered','grunge') order by code='vintage_layered' desc limit 1;
 if y2k_id is null and vintage_id is not null then
  -- y2k 행이 없으면 vintage_layered 행을 그대로 y2k_vintage로 쓴다.
  y2k_id:=vintage_id; vintage_id:=null;
 end if;
 if y2k_id is not null and vintage_id is not null then
  perform public.g12_merge_aesthetic(vintage_id,y2k_id);
  update public.aesthetics set active=false,style_id=null,
   definition='2026-12-02 추구미 7종 이관: y2k_vintage로 합쳐 비활성. 참조는 모두 y2k_vintage로 옮김'
   where id=vintage_id;
 end if;
 if y2k_id is not null then
  update public.aesthetics set code='y2k_vintage' where id=y2k_id;
 end if;
end $$;

insert into public.aesthetics(code,label,definition,version) values
 ('minimal','미니멀','AI configs/style_ids.yaml 기준','ai-style-ids-20261202'),
 ('casual','캐주얼','AI configs/style_ids.yaml 기준','ai-style-ids-20261202'),
 ('feminine','러블리/페미닌','AI configs/style_ids.yaml 기준','ai-style-ids-20261202'),
 ('street','걸리시 스트릿','AI configs/style_ids.yaml 기준','ai-style-ids-20261202'),
 ('y2k_vintage','Y2K/빈티지','AI configs/style_ids.yaml 기준','ai-style-ids-20261202'),
 ('office_classic','오피스/클래식','AI configs/style_ids.yaml 기준','ai-style-ids-20261202'),
 ('bohemian','보헤미안','AI configs/style_ids.yaml 기준','ai-style-ids-20261202')
 on conflict(code) do nothing;

-- 기존 행은 UUID를 유지한다(점수·선호가 UUID를 참조). 번호·표시 이름·버전만 맞춘다.
update public.aesthetics a set style_id=v.style_id,label=v.label,active=true,version='ai-style-ids-20261202',
 definition=case when a.version='ai-style-ids-20261202' then a.definition
  else 'AI configs/style_ids.yaml 기준(2026-12-02 7종 이관, 이전 정의: '||left(a.definition,200)||')' end
 from (values (1,'minimal','미니멀'),(2,'casual','캐주얼'),(3,'feminine','러블리/페미닌'),(4,'street','걸리시 스트릿'),
  (5,'y2k_vintage','Y2K/빈티지'),(6,'office_classic','오피스/클래식'),(7,'bohemian','보헤미안')) v(style_id,code,label)
 where a.code=v.code;

-- 7종 밖의 다른 활성 행이 있으면 조용히 바꾸지 않고 멈춘다(이관 규칙을 먼저 정해야 한다).
do $$ begin
 if exists(select 1 from public.aesthetics where active and style_id is null) then
  raise exception 'aesthetic_migration_needs_decision' using
   hint='active aesthetics outside the seven style ids exist; decide their mapping before applying 20261202090001';
 end if;
 if (select count(*) from public.aesthetics where active)<>7 then raise exception 'aesthetic_seven_expected'; end if;
end $$;
-- 활성 행의 style_id를 제약으로 강제하지 않는다(시험용·추가 행 허용). style_id가 없는 추구미는 AI 추천 요청에서 빠지고
-- 메인 추구미에 style_id가 없으면 백엔드는 기존 규칙 엔진으로 추천한다.
