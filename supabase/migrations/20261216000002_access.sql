-- Who can read and write what. Table grants say which actions exist at all;
-- RLS policies say which rows. Anything not granted here is refused.

-- Questions the policies ask ---------------------------------------------------
-- security definer, so a policy on one table can look at another without recursion.

create function private.has_role(p_company uuid, variadic p_roles public.member_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members
                 where user_id = auth.uid() and company_id = p_company and role = any (p_roles));
$$;

-- HR and the AI agent see every applicant; a hiring manager sees their own jobs' applicants.
create function private.sees_job_people(p_job uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.jobs j
                 join public.members m on m.company_id = j.company_id and m.user_id = auth.uid()
                 where j.id = p_job
                   and (m.role in ('hr_admin', 'ai_agent') or j.hiring_manager_id = m.id));
$$;

create function private.sees_app(p_application uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.applications a
                 where a.id = p_application and private.sees_job_people(a.job_id));
$$;

create function private.owns_app(p_application uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.applications a
                 join public.candidates c on c.id = a.candidate_id
                 where a.id = p_application and c.user_id = auth.uid());
$$;

create function private.app_stage(p_application uuid) returns public.app_stage
language sql stable security definer set search_path = '' as $$
  select stage from public.applications where id = p_application;
$$;

create function private.applied_to_job(p_job uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.applications a join public.candidates c on c.id = a.candidate_id
                 where a.job_id = p_job and c.user_id = auth.uid());
$$;

create function private.applied_to_company(p_company uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.candidates where company_id = p_company and user_id = auth.uid());
$$;

create function private.is_joiner(p_company uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.applications a join public.candidates c on c.id = a.candidate_id
                 where a.company_id = p_company and c.user_id = auth.uid() and a.stage in ('onboarding', 'joined'));
$$;

create function private.manages_candidate(p_candidate uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.applications a
                 where a.candidate_id = p_candidate and private.sees_job_people(a.job_id));
$$;

create function private.has_open_job(p_company uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.jobs where company_id = p_company and status = 'open');
$$;

create function private.job_is_draft(p_job uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.jobs where id = p_job and status = 'draft');
$$;

create function private.sees_run(p_run uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.agent_runs r where r.id = p_run
                 and (private.has_role(r.company_id, 'hr_admin', 'ai_agent')
                      or private.sees_job_people(r.job_id) or private.sees_app(r.application_id)));
$$;

create function private.interview_app(p_interview uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select application_id from public.interviews where id = p_interview;
$$;

-- Start from nothing, then grant ------------------------------------------------

do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('revoke all on public.%I from anon, authenticated', t.tablename);
    execute format('grant all on public.%I to service_role', t.tablename);
  end loop;
end $$;

grant usage on schema private to anon, authenticated, service_role;
revoke execute on all functions in schema private from public;
grant execute on all functions in schema private to anon, authenticated, service_role;

grant select on public.companies, public.jobs to anon;
grant select on all tables in schema public to authenticated;
grant insert (company_id, title, location, hiring_manager_id), delete on public.jobs to authenticated;
grant update (title, location, jd_text, status, hiring_manager_id) on public.jobs to authenticated;
grant insert, update on public.job_notes, public.rubrics to authenticated;
grant update (about, teaching_mode) on public.companies to authenticated;
grant insert on public.screenings, public.agent_runs, public.agent_steps, public.interview_scores,
  public.notifications to authenticated;
grant update (status, error, input_tokens, output_tokens, finished_at) on public.agent_runs to authenticated;
grant insert, update on public.interview_plans to authenticated;
grant insert (application_id, company_id, annual_salary, currency, joining_date) on public.offers to authenticated;
grant update (annual_salary, currency, joining_date, letter_text) on public.offers to authenticated;
grant update (day1_plan, start_date) on public.onboarding to authenticated;
grant insert, update, delete on public.handbook_sections to authenticated;
grant insert on public.buddy_messages to authenticated;
-- No insert, update or delete on: applications, decisions, interviews, interview_turns,
-- onboarding_items, cv_texts, cv_redactions, audit_log. Those change only through functions.

-- Policies ----------------------------------------------------------------------

create policy "stage moves are public knowledge" on public.stage_moves for select to authenticated using (true);

create policy "read" on public.companies for select to anon, authenticated using (
  private.has_open_job(id) or private.has_role(id, 'hr_admin', 'hiring_manager', 'ai_agent') or private.applied_to_company(id));
create policy "hr edits" on public.companies for update to authenticated
  using (private.has_role(id, 'hr_admin')) with check (private.has_role(id, 'hr_admin'));

create policy "colleagues" on public.members for select to authenticated
  using (private.has_role(company_id, 'hr_admin', 'hiring_manager', 'ai_agent'));

create policy "open jobs are public" on public.jobs for select to anon using (status = 'open');
create policy "read" on public.jobs for select to authenticated using (
  status = 'open' or private.has_role(company_id, 'hr_admin', 'hiring_manager', 'ai_agent') or private.applied_to_job(id));
create policy "hr creates" on public.jobs for insert to authenticated with check (private.has_role(company_id, 'hr_admin'));
create policy "hr edits" on public.jobs for update to authenticated
  using (private.has_role(company_id, 'hr_admin')) with check (private.has_role(company_id, 'hr_admin'));
create policy "ai edits drafts" on public.jobs for update to authenticated
  using (status = 'draft' and private.has_role(company_id, 'ai_agent'))
  with check (status = 'draft' and private.has_role(company_id, 'ai_agent'));
create policy "hr deletes drafts" on public.jobs for delete to authenticated
  using (status = 'draft' and private.has_role(company_id, 'hr_admin'));

create policy "staff read" on public.job_notes for select to authenticated
  using (private.has_role(company_id, 'hr_admin', 'hiring_manager', 'ai_agent'));
create policy "hr writes" on public.job_notes for insert to authenticated with check (private.has_role(company_id, 'hr_admin'));
create policy "hr edits" on public.job_notes for update to authenticated
  using (private.has_role(company_id, 'hr_admin')) with check (private.has_role(company_id, 'hr_admin'));

-- The rubric is frozen once a job is published, so everyone is scored on the same one.
create policy "staff read" on public.rubrics for select to authenticated
  using (private.has_role(company_id, 'hr_admin', 'hiring_manager', 'ai_agent'));
create policy "write while draft" on public.rubrics for insert to authenticated
  with check (private.has_role(company_id, 'hr_admin', 'ai_agent') and private.job_is_draft(job_id));
create policy "edit while draft" on public.rubrics for update to authenticated
  using (private.has_role(company_id, 'hr_admin', 'ai_agent') and private.job_is_draft(job_id))
  with check (private.has_role(company_id, 'hr_admin', 'ai_agent') and private.job_is_draft(job_id));

create policy "read" on public.candidates for select to authenticated using (
  user_id = (select auth.uid()) or private.has_role(company_id, 'hr_admin', 'ai_agent') or private.manages_candidate(id));
create policy "read" on public.applications for select to authenticated
  using (private.sees_job_people(job_id) or private.owns_app(id));

create policy "hr only" on public.cv_texts for select to authenticated using (private.has_role(company_id, 'hr_admin'));
create policy "staff read" on public.cv_redactions for select to authenticated using (private.sees_app(application_id));

create policy "staff read" on public.screenings for select to authenticated using (private.sees_app(application_id));
create policy "ai saves" on public.screenings for insert to authenticated
  with check (private.has_role(company_id, 'ai_agent') and private.app_stage(application_id) = 'applied');

create policy "read" on public.interviews for select to authenticated
  using (private.sees_app(application_id) or private.owns_app(application_id));
create policy "staff read" on public.interview_plans for select to authenticated
  using (private.sees_app(private.interview_app(interview_id)));
create policy "ai saves" on public.interview_plans for insert to authenticated with check (private.has_role(company_id, 'ai_agent'));
create policy "ai edits" on public.interview_plans for update to authenticated
  using (private.has_role(company_id, 'ai_agent')) with check (private.has_role(company_id, 'ai_agent'));
create policy "read" on public.interview_turns for select to authenticated
  using (private.sees_app(private.interview_app(interview_id)) or private.owns_app(private.interview_app(interview_id)));
create policy "staff read" on public.interview_scores for select to authenticated
  using (private.sees_app(private.interview_app(interview_id)));
create policy "ai saves" on public.interview_scores for insert to authenticated
  with check (private.has_role(company_id, 'ai_agent'));

create policy "people read" on public.decisions for select to authenticated using (
  private.sees_app(application_id) and private.has_role(company_id, 'hr_admin', 'hiring_manager'));

create policy "read" on public.offers for select to authenticated using (
  private.has_role(company_id, 'hr_admin', 'ai_agent') or (status <> 'draft' and private.owns_app(application_id)));
create policy "hr creates" on public.offers for insert to authenticated
  with check (private.has_role(company_id, 'hr_admin') and private.app_stage(application_id) = 'offer_drafted');
create policy "edit while draft" on public.offers for update to authenticated
  using (status = 'draft' and private.has_role(company_id, 'hr_admin', 'ai_agent'))
  with check (status = 'draft' and private.has_role(company_id, 'hr_admin', 'ai_agent'));

create policy "read" on public.onboarding for select to authenticated
  using (private.has_role(company_id, 'hr_admin', 'ai_agent') or private.owns_app(application_id));
create policy "hr edits" on public.onboarding for update to authenticated
  using (private.has_role(company_id, 'hr_admin')) with check (private.has_role(company_id, 'hr_admin'));
create policy "read" on public.onboarding_items for select to authenticated
  using (private.has_role(company_id, 'hr_admin', 'ai_agent') or private.owns_app(application_id));

create policy "read" on public.handbook_sections for select to authenticated using (
  private.has_role(company_id, 'hr_admin', 'hiring_manager', 'ai_agent') or private.is_joiner(company_id));
create policy "hr adds" on public.handbook_sections for insert to authenticated with check (private.has_role(company_id, 'hr_admin'));
create policy "hr edits" on public.handbook_sections for update to authenticated
  using (private.has_role(company_id, 'hr_admin')) with check (private.has_role(company_id, 'hr_admin'));
create policy "hr removes" on public.handbook_sections for delete to authenticated using (private.has_role(company_id, 'hr_admin'));

create policy "read" on public.buddy_messages for select to authenticated
  using (private.has_role(company_id, 'hr_admin', 'ai_agent') or private.owns_app(application_id));
create policy "joiner asks" on public.buddy_messages for insert to authenticated with check (
  role = 'user' and private.owns_app(application_id) and private.app_stage(application_id) in ('onboarding', 'joined'));
create policy "ai answers" on public.buddy_messages for insert to authenticated
  with check (role = 'assistant' and private.has_role(company_id, 'ai_agent'));

create policy "read" on public.notifications for select to authenticated using (
  private.has_role(company_id, 'hr_admin', 'ai_agent') or (audience = 'candidate' and private.owns_app(application_id)));
create policy "ai sends" on public.notifications for insert to authenticated with check (private.has_role(company_id, 'ai_agent'));

create policy "staff read" on public.agent_runs for select to authenticated using (
  private.has_role(company_id, 'hr_admin', 'ai_agent') or private.sees_job_people(job_id) or private.sees_app(application_id));
create policy "ai starts" on public.agent_runs for insert to authenticated with check (private.has_role(company_id, 'ai_agent'));
create policy "ai finishes" on public.agent_runs for update to authenticated
  using (private.has_role(company_id, 'ai_agent')) with check (private.has_role(company_id, 'ai_agent'));
create policy "staff read" on public.agent_steps for select to authenticated using (private.sees_run(run_id));
create policy "ai logs" on public.agent_steps for insert to authenticated with check (private.has_role(company_id, 'ai_agent'));

create policy "staff read" on public.ml_scores for select to authenticated using (private.sees_app(application_id));

create policy "people read" on public.audit_log for select to authenticated using (
  private.has_role(company_id, 'hr_admin')
  or (private.has_role(company_id, 'hiring_manager') and private.sees_app(application_id)));

-- Files -------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('cvs', 'cvs', false, 5242880, array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('onboarding', 'onboarding', false, 5242880, array['application/pdf', 'image/png', 'image/jpeg']);

-- "{company}/{application}/file" -> the application, if the company in the path is right
create function private.path_app(p_name text) returns public.applications
language plpgsql stable security definer set search_path = '' as $$
declare a public.applications;
begin
  if p_name !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+$' then return null; end if;
  select * into a from public.applications
   where id = split_part(p_name, '/', 2)::uuid and company_id = split_part(p_name, '/', 1)::uuid;
  return a;
end $$;
revoke execute on function private.path_app(text) from public;
grant execute on function private.path_app(text) to authenticated, service_role;

create policy "cv: owner uploads once" on storage.objects for insert to authenticated with check (
  bucket_id = 'cvs' and private.owns_app((private.path_app(name)).id)
  and (private.path_app(name)).consent and (private.path_app(name)).cv_path is null
  and (private.path_app(name)).stage = 'applied');
create policy "cv: staff and owner read" on storage.objects for select to authenticated using (
  bucket_id = 'cvs' and (
    private.owns_app((private.path_app(name)).id)
    or (private.sees_app((private.path_app(name)).id)
        and private.has_role((private.path_app(name)).company_id, 'hr_admin', 'hiring_manager'))));
create policy "onboarding: owner uploads" on storage.objects for insert to authenticated with check (
  bucket_id = 'onboarding' and private.owns_app((private.path_app(name)).id)
  and (private.path_app(name)).stage = 'onboarding');
create policy "onboarding: hr and owner read" on storage.objects for select to authenticated using (
  bucket_id = 'onboarding' and (
    private.owns_app((private.path_app(name)).id)
    or private.has_role((private.path_app(name)).company_id, 'hr_admin')));

-- Live updates ------------------------------------------------------------------

alter publication supabase_realtime add table
  public.applications, public.agent_runs, public.agent_steps, public.interviews, public.interview_turns,
  public.interview_scores, public.onboarding_items, public.buddy_messages, public.notifications, public.jobs;
