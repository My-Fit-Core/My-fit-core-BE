create table public.model_lab_state (
  path text primary key check (path ~ '^lab-v1/(team|check)/(worker|jobs)\.json$'),
  value jsonb not null,
  revision uuid not null
);
alter table public.model_lab_state enable row level security;
revoke all on public.model_lab_state from public, anon, authenticated;
grant select, insert, update on public.model_lab_state to service_role;

insert into storage.buckets (id, name, public)
values ('model-lab-private', 'model-lab-private', false);
