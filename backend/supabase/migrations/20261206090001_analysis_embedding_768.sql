-- 신규 분석만 검사한다. 저장한 초안과 확정 의류의 벡터는 보존한다.
create or replace function public.apply_analysis_ai_result(
 p_ai_job_id uuid,p_payload_hash text,p_status text,p_model_versions jsonb,p_items jsonb,p_errors jsonb,
 p_embedding_model text,p_embeddings jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.analysis_ai_dispatches; converted jsonb:='[]'::jsonb; item jsonb; attrs jsonb; scores jsonb; response jsonb;
 e record;
begin
 if p_ai_job_id is null or jsonb_typeof(p_items) is distinct from 'array' or jsonb_typeof(p_embeddings) is distinct from 'object'
 or (p_embedding_model is not null and p_embedding_model <> 'marqo-fashion-siglip')
 or (p_embeddings <> '{}'::jsonb and (p_embedding_model is null
     or (p_model_versions->>'embedding') is distinct from p_embedding_model))
 then raise exception 'invalid_callback' using errcode='22023'; end if;
 for e in select key,value from jsonb_each(p_embeddings) loop
  if e.key!~'^[0-5]$' or jsonb_typeof(e.value) is distinct from 'array' or jsonb_array_length(e.value)<>768
  or exists(select 1 from jsonb_array_elements(e.value) x where jsonb_typeof(x)<>'number' or abs((x#>>'{}')::numeric)>1)
  or not exists(select 1 from jsonb_array_elements(p_items) i where i->>'item_index'=e.key)
  then raise exception 'invalid_embedding' using errcode='22023'; end if;
 end loop;
 select * into d from public.analysis_ai_dispatches where ai_job_id=p_ai_job_id for update;
 if not found then raise exception 'job_not_found' using errcode='P0002'; end if;
 for item in select value from jsonb_array_elements(p_items) loop
  attrs:=item->'attributes';
  if jsonb_typeof(attrs)='object' and attrs?'style_scores' then
   select coalesce(jsonb_agg(jsonb_build_object('aesthetic_id',a.id,'score',s.score) order by a.style_id),'[]'::jsonb) into scores
   from (select (x->>'style_id')::integer as style_id,max((x->>'score')::numeric) as score
         from jsonb_array_elements(case when jsonb_typeof(attrs->'style_scores')='array' then attrs->'style_scores' else '[]'::jsonb end) x
         where jsonb_typeof(x->'style_id')='number' and (x->>'style_id')~'^[0-9]{1,3}$'
          and jsonb_typeof(x->'score')='number' and (x->>'score')::numeric between 0 and 1
         group by 1) s
   join public.aesthetics a on a.style_id=s.style_id;
   attrs:=(attrs-'style_scores')||jsonb_build_object('aesthetic_scores',scores);
   item:=jsonb_set(item,'{attributes}',attrs);
  end if;
  converted:=converted||jsonb_build_array(item);
 end loop;
 response:=public.apply_analysis_result(d.event_id,d.job_id,d.attempt,d.lease_token,p_payload_hash,
  p_status,p_model_versions,converted,p_errors);
 if (response->>'applied')::boolean then
  insert into public.garment_draft_embeddings(draft_id,user_id,model_version,embedding)
  select g.id,g.user_id,p_embedding_model,array(select (x#>>'{}')::real from jsonb_array_elements(e2.value) with ordinality v(x, position) order by position)
  from jsonb_each(p_embeddings) e2
  join public.garment_drafts g on g.job_id=d.job_id and g.item_index=e2.key::integer;
  update public.analysis_ai_dispatches set status='completed',updated_at=now() where ai_job_id=d.ai_job_id;
 end if;
 return response||jsonb_build_object('ai_job_id',d.ai_job_id);
end $$;
