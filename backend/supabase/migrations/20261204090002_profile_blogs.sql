-- 첫 주소는 기존 url에 둔다. 추가 주소는 입력한 순서로 보관한다.
alter table public.profile_links add column extra_urls text[] not null default '{}',
 add check (service='blog' or cardinality(extra_urls)=0);

alter function public.update_my_profile_settings(boolean,text,boolean,text,boolean,uuid,boolean,boolean,boolean,jsonb)
 rename to update_my_profile_single_links;
revoke all on function public.update_my_profile_single_links(boolean,text,boolean,text,boolean,uuid,boolean,boolean,boolean,jsonb)
 from public,anon,authenticated;

create function public.update_my_profile_settings(
 p_set_display_name boolean,p_display_name text,p_set_timezone boolean,p_timezone text,
 p_set_avatar boolean,p_avatar_upload_id uuid,p_accept_ai_notice boolean,
 p_set_training_consent boolean,p_training_consent boolean,p_sns_links jsonb default null
) returns void language plpgsql security definer set search_path='' as $$
declare links jsonb:=p_sns_links; urls text[]; entry jsonb; address text;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='42501'; end if;
 if links ? 'blogs' then
  if links ? 'blog' or jsonb_typeof(links->'blogs') <> 'array' then
   raise exception 'invalid_sns_links' using errcode='22023';
  end if;
  urls:='{}';
  for entry in select value from jsonb_array_elements(links->'blogs') loop
   address:=entry#>>'{}';
   if jsonb_typeof(entry)<>'string' or length(address)>300
    or address!~*'^https://[^/?#@[:space:]\\]+([/?#]|$)' or address~'[[:space:]\\]' then
    raise exception 'invalid_sns_links' using errcode='22023';
   end if;
   urls:=array_append(urls,address);
  end loop;
  links:=(links-'blogs')||jsonb_build_object('blog',urls[1]);
 end if;
 -- 기존 함수가 프로필 행을 잠근다. 첫 주소와 추가 주소를 같은 트랜잭션에서 저장한다.
 perform public.update_my_profile_single_links(p_set_display_name,p_display_name,p_set_timezone,p_timezone,
  p_set_avatar,p_avatar_upload_id,p_accept_ai_notice,p_set_training_consent,p_training_consent,links);
 if cardinality(urls)>0 then
  update public.profile_links set extra_urls=urls[2:] where user_id=auth.uid() and service='blog';
 end if;
end $$;
revoke all on function public.update_my_profile_settings(boolean,text,boolean,text,boolean,uuid,boolean,boolean,boolean,jsonb)
 from public,anon;
grant execute on function public.update_my_profile_settings(boolean,text,boolean,text,boolean,uuid,boolean,boolean,boolean,jsonb)
 to authenticated;
