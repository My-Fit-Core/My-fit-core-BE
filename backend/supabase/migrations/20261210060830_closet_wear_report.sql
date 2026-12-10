-- 한 SQL 스냅샷에서 본인의 활성 의류와 실제 착용 기록을 읽는다.
create function public.get_my_wear_report()
returns jsonb language sql stable security invoker set search_path = '' as $$
with period as (
  select (now() at time zone timezone)::date as end_date
  from public.profiles where id = (select auth.uid())
), counts as (
  select lower(item->>'garment_id') as garment_id, count(distinct entry.id) as wear_count
  from public.ootd_entries entry cross join period
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(entry.item_snapshot) = 'array' then entry.item_snapshot else '[]'::jsonb end
  ) item
  where entry.user_id = (select auth.uid()) and entry.wear_status = 'worn'
    and entry.worn_on between period.end_date - 29 and period.end_date
  group by lower(item->>'garment_id')
), ranked as (
  select g.id, g.category, g.attributes, g.asset_id, coalesce(c.wear_count, 0) as wear_count,
    row_number() over (partition by g.category order by coalesce(c.wear_count, 0) desc, g.id) as most,
    row_number() over (partition by g.category order by coalesce(c.wear_count, 0), g.id) as least,
    count(*) over (partition by g.category) as registered_count
  from public.garments g left join counts c on c.garment_id = g.id::text
  where g.user_id = (select auth.uid()) and g.deleted_at is null and g.category in ('top', 'bottom')
), cards as (
  select r.*, jsonb_build_object('garment_id', r.id, 'category', r.category,
    'subcategory', r.attributes->>'subcategory', 'name', nullif(r.attributes->>'name',''),
    'wear_count', r.wear_count, 'image_path', a.object_key) as card
  from ranked r left join public.garment_assets a on a.id = r.asset_id and a.user_id = (select auth.uid())
    and a.bucket_id = 'closet-private' and a.kind = 'cutout' and a.deleted_at is null and a.verified_at is not null
  where r.most <= 3 or r.least <= 3
), lists as (
  select kind, jsonb_build_object('registered_count', coalesce(max(registered_count), 0),
    'most_worn', coalesce(jsonb_agg(card order by most) filter (where most <= 3), '[]'),
    'least_worn', coalesce(jsonb_agg(card order by least) filter (where least <= 3), '[]')) as value
  from (values ('top'), ('bottom')) categories(kind)
  left join cards on category = kind group by kind
)
select jsonb_build_object('period', jsonb_build_object('start_date', end_date - 29, 'end_date', end_date))
  || (select jsonb_object_agg(kind, value) from lists) from period
$$;
revoke all on function public.get_my_wear_report() from public, anon;
grant execute on function public.get_my_wear_report() to authenticated;
