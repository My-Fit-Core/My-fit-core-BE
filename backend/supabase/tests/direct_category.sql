begin;
insert into auth.users(id) values ('aa100000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claim.sub','aa100000-0000-4000-8000-000000000001',true);
do $$ declare created jsonb; begin
 created := public.create_my_garment_batch('image/jpeg',50,'register-beanie','hat');
 if created is distinct from public.create_my_garment_batch('image/jpeg',50,'register-beanie','hat')
 then raise exception '같은 요청의 배치 ID가 다르다'; end if;
 begin perform public.create_my_garment_batch('image/jpeg',50,'register-beanie');
 raise exception '등록 종류 변경을 수락했다'; exception when raise_exception then if sqlerrm<>'idempotency_conflict' then raise; end if; end;
 begin perform public.create_my_garment_batch('image/jpeg',50,'invalid-direct','dress');
 raise exception '자동 등록 종류를 직접 지정했다'; exception when invalid_parameter_value then null; end;
 perform set_config('test.batch_id',created#>>'{batch,id}',true);
end $$;
reset role;
do $$ declare b uuid:=current_setting('test.batch_id')::uuid; owner_id uuid:='aa100000-0000-4000-8000-000000000001'; j uuid; begin
 update public.garment_assets set verified_at=now() where batch_id=b;
 update public.garment_batches set status='processing' where id=b;
 insert into public.analysis_jobs(user_id,batch_id,status) values(owner_id,b,'queued') returning id into j;
 if public.begin_analysis_ai_dispatch(j,900)->>'category' is distinct from 'hat' then raise exception '분석 요청에서 모자가 누락됐다'; end if;
end $$;
rollback;
