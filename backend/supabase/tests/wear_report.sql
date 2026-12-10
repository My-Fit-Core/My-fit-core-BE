-- 시험 자료는 끝에서 모두 되돌린다.
begin;
insert into auth.users(id) values ('7a000000-0000-4000-8000-000000000001'), ('7a000000-0000-4000-8000-000000000002');
update public.profiles set timezone='Pacific/Kiritimati' where id='7a000000-0000-4000-8000-000000000001';
insert into public.garment_batches(id,user_id,status) values
 ('7a100000-0000-4000-8000-000000000001','7a000000-0000-4000-8000-000000000001','confirmed');
insert into public.garment_assets(id,user_id,batch_id,kind,object_key,content_type,byte_size,verified_at)
 select ('7a200000-0000-4000-8000-00000000000'||n)::uuid,'7a000000-0000-4000-8000-000000000001','7a100000-0000-4000-8000-000000000001','cutout',
 '7a000000-0000-4000-8000-000000000001/'||n||'.png','image/png',10,now() from generate_series(1,6) n;
insert into public.analysis_jobs(id,user_id,batch_id,status) values
 ('7a300000-0000-4000-8000-000000000001','7a000000-0000-4000-8000-000000000001','7a100000-0000-4000-8000-000000000001','succeeded');
insert into public.garment_drafts(id,user_id,batch_id,job_id,item_index,asset_id,status,raw_prediction,model_version)
 select ('7a400000-0000-4000-8000-00000000000'||n)::uuid,'7a000000-0000-4000-8000-000000000001','7a100000-0000-4000-8000-000000000001',
 '7a300000-0000-4000-8000-000000000001',n-1,('7a200000-0000-4000-8000-00000000000'||n)::uuid,'confirmed','{}','v1' from generate_series(1,6) n;
insert into public.garments(id,user_id,source_draft_id,asset_id,category,deleted_at)
 select ('7a500000-0000-4000-8000-00000000000'||n)::uuid,'7a000000-0000-4000-8000-000000000001',('7a400000-0000-4000-8000-00000000000'||n)::uuid,
 ('7a200000-0000-4000-8000-00000000000'||n)::uuid,(array['top','top','top','bottom','bottom','top'])[n],
 case when n=6 then now() end from generate_series(1,6) n;
insert into public.ootd_entries(id,user_id,worn_on,wear_status,item_snapshot)
 select ('7a600000-0000-4000-8000-00000000000'||n)::uuid,'7a000000-0000-4000-8000-000000000001',
 (now() at time zone 'Pacific/Kiritimati')::date + delta, state,
 jsonb_build_array(jsonb_build_object('garment_id','7a500000-0000-4000-8000-000000000001'),
 jsonb_build_object('garment_id','7a500000-0000-4000-8000-000000000001'),jsonb_build_object('garment_id','7a500000-0000-4000-8000-00000000000'||pants))
 from (values (1,-29,'worn',4),(2,0,'worn',4),(3,0,'worn',5),(4,-1,'worn',4),
 (5,-30,'worn',4),(6,1,'worn',4),(7,0,'planned',4)) fixtures(n,delta,state,pants);
set local role authenticated;
select set_config('request.jwt.claim.sub','7a000000-0000-4000-8000-000000000001',true);
do $$ declare r jsonb:=public.get_my_wear_report(); today date:=(now() at time zone 'Pacific/Kiritimati')::date; begin
 if r#>>'{period,start_date}' is distinct from (today-29)::text or r#>>'{period,end_date}' is distinct from today::text
 or jsonb_path_query_array(r,'$.top.most_worn[*].wear_count') <> '[4,0,0]'
 or jsonb_path_query_array(r,'$.top.least_worn[*].wear_count') <> '[0,0,4]'
 or r#>>'{top,least_worn,0,garment_id}' <> '7a500000-0000-4000-8000-000000000002'
 or r#>>'{top,registered_count}' <> '3' or r#>>'{bottom,registered_count}' <> '2'
 or jsonb_path_query_array(r,'$.bottom.most_worn[*].wear_count') <> '[3,1]' then raise exception '기간·횟수·순위 불일치: %',r; end if;
end $$;
select set_config('request.jwt.claim.sub','7a000000-0000-4000-8000-000000000002',true);
do $$ begin if public.get_my_wear_report()->'top' is distinct from '{"registered_count":0,"most_worn":[],"least_worn":[]}'::jsonb
 then raise exception '다른 사용자 의류 노출'; end if; end $$;
reset role;
update public.ootd_entries set item_snapshot='[]' where id='7a600000-0000-4000-8000-000000000001';
delete from public.ootd_entries where id='7a600000-0000-4000-8000-000000000002';
select set_config('request.jwt.claim.sub','7a000000-0000-4000-8000-000000000001',true);
do $$ begin if public.get_my_wear_report()#>>'{top,most_worn,0,wear_count}' is distinct from '2'
 then raise exception '착장 수정·삭제 집계 실패'; end if; end $$;
delete from public.ootd_entries;
update public.garments set deleted_at=null where id='7a500000-0000-4000-8000-000000000006';
update public.garments set deleted_at=now() where id='7a500000-0000-4000-8000-000000000004';
do $$ declare r jsonb:=public.get_my_wear_report(); begin
 if r#>>'{top,registered_count}' <> '4' or jsonb_path_query_array(r,'$.top.most_worn[*].wear_count') <> '[0,0,0]'
 or r#>'{top,most_worn}' <> r#>'{top,least_worn}' or jsonb_array_length(r#>'{bottom,most_worn}')<>1
 then raise exception '전부 0회·1벌·4벌 불일치'; end if;
 if has_function_privilege('anon','public.get_my_wear_report()','execute') then raise exception '익명 접근 허용'; end if;
end $$;
rollback;
