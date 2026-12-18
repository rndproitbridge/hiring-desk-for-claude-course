-- HireDesk tables. Who may read what is explained in docs/data-model.md.

create type public.member_role as enum ('hr_admin', 'hiring_manager', 'ai_agent');
create type public.app_stage as enum (
  'applied', 'screened', 'interview_invited', 'interviewed', 'offer_drafted',
  'offer_sent', 'onboarding', 'joined', 'rejected', 'offer_declined', 'withdrawn'
);

create schema private;

-- Companies and people ------------------------------------------------------

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  about text not null default '',
  teaching_mode boolean not null default false,  -- slows agent steps down and explains them
  created_at timestamptz not null default now()
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  user_id uuid not null unique references auth.users on delete cascade,
  role public.member_role not null,
  full_name text not null,
  created_at timestamptz not null default now(),
  unique (id, company_id)
);

-- Jobs ----------------------------------------------------------------------

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  title text not null check (length(title) between 2 and 120),
  location text not null default '',
  jd_text text not null default '',
  status text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  hiring_manager_id uuid,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (hiring_manager_id, company_id) references public.members (id, company_id)
);

-- HR's rough notes live apart from jobs, because an open job is public.
create table public.job_notes (
  job_id uuid primary key,
  company_id uuid not null,
  notes text not null default '',
  foreign key (job_id, company_id) references public.jobs (id, company_id) on delete cascade
);

-- [{ "id": "c1", "name": "...", "description": "...", "weight": 30 }], weights add up to 100
create function private.criteria_ok(c jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(c) = 'array'
     and jsonb_array_length(c) between 3 and 6
     and (select sum((e ->> 'weight')::int) = 100
             and min((e ->> 'weight')::int) > 0
             and count(distinct e ->> 'id') = count(*)
          from jsonb_array_elements(c) e);
$$;

create table public.rubrics (
  job_id uuid primary key,
  company_id uuid not null,
  must_haves jsonb not null default '[]' check (jsonb_typeof(must_haves) = 'array'),
  criteria jsonb not null check (private.criteria_ok(criteria)),
  updated_at timestamptz not null default now(),
  foreign key (job_id, company_id) references public.jobs (id, company_id) on delete cascade
);

-- Candidates and applications -----------------------------------------------

create table public.candidates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  full_name text not null check (length(full_name) between 2 and 120),
  email text not null,
  phone text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, user_id),
  unique (id, company_id)
);

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  job_id uuid not null,
  candidate_id uuid not null,
  stage public.app_stage not null default 'applied',
  consent boolean not null,
  consent_at timestamptz,
  cv_path text,
  created_at timestamptz not null default now(),
  stage_changed_at timestamptz not null default now(),
  unique (job_id, candidate_id),
  unique (id, company_id),
  foreign key (job_id, company_id) references public.jobs (id, company_id) on delete cascade,
  foreign key (candidate_id, company_id) references public.candidates (id, company_id) on delete cascade
);

-- The original CV text: HR only. Agents work from cv_redactions.
create table public.cv_texts (
  application_id uuid primary key,
  company_id uuid not null,
  original_text text not null,
  foreign key (application_id, company_id) references public.applications (id, company_id) on delete cascade
);

create table public.cv_redactions (
  application_id uuid primary key,
  company_id uuid not null,
  redacted_text text not null,
  removed jsonb not null default '[]',  -- [{ "kind": "religion", "count": 1 }]
  flags jsonb not null default '[]',    -- lines that look like hidden instructions
  foreign key (application_id, company_id) references public.applications (id, company_id) on delete cascade
);

-- Agent activity ------------------------------------------------------------

create table public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  agent text not null check (agent in ('jd_writer', 'screener', 'interviewer', 'offer_writer', 'onboarding_buddy')),
  job_id uuid,
  application_id uuid,
  status text not null default 'running' check (status in ('running', 'done', 'failed')),
  error text,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (id, company_id),
  foreign key (job_id, company_id) references public.jobs (id, company_id) on delete cascade,
  foreign key (application_id, company_id) references public.applications (id, company_id) on delete cascade
);

create table public.agent_steps (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  run_id uuid not null,
  step_no int not null,
  kind text not null check (kind in ('read', 'think', 'tool', 'result', 'decision')),
  summary text not null,
  explanation text not null default '',
  detail jsonb,
  created_at timestamptz not null default now(),
  unique (run_id, step_no),
  foreign key (run_id, company_id) references public.agent_runs (id, company_id) on delete cascade
);

-- Screening -----------------------------------------------------------------

create table public.screenings (
  application_id uuid primary key,
  company_id uuid not null,
  run_id uuid references public.agent_runs on delete set null,
  recommendation text not null check (recommendation in ('shortlist', 'hold', 'reject')),
  ai_recommendation text not null check (ai_recommendation in ('shortlist', 'hold', 'reject')),
  override_reason text,          -- why our rules changed the AI's answer
  summary text not null,
  score numeric(5, 2) not null check (score between 0 and 100),
  criteria jsonb not null,       -- [{ id, name, weight, score | null, quote | null, reason }]
  must_haves jsonb not null,     -- [{ text, met, quote | null }]
  transferable jsonb,            -- { reason, quote } when relevant experience was found
  created_at timestamptz not null default now(),
  foreign key (application_id, company_id) references public.applications (id, company_id) on delete cascade
);

-- Interviews ----------------------------------------------------------------

create table public.interviews (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  application_id uuid not null,
  token_hash text not null unique,   -- the link itself is never stored
  status text not null default 'invited'
    check (status in ('invited', 'in_progress', 'completed', 'human_requested', 'replaced')),
  consent_at timestamptz,
  started_at timestamptz,
  deadline timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (application_id, company_id) references public.applications (id, company_id) on delete cascade
);
create unique index one_live_interview on public.interviews (application_id) where status <> 'replaced';

-- Staff only: the candidate must not see questions in advance.
create table public.interview_plans (
  interview_id uuid primary key,
  company_id uuid not null,
  questions jsonb not null default '[]',  -- [{ criterion_id, question }]
  human_notes text,
  foreign key (interview_id, company_id) references public.interviews (id, company_id) on delete cascade
);

create table public.interview_turns (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  interview_id uuid not null,
  turn_no int not null,
  speaker text not null check (speaker in ('ai', 'candidate')),
  question_no int not null,
  is_follow_up boolean not null default false,
  content text not null check (length(content) between 1 and 4000),
  created_at timestamptz not null default now(),
  unique (interview_id, turn_no),
  foreign key (interview_id, company_id) references public.interviews (id, company_id) on delete cascade
);

create table public.interview_scores (
  interview_id uuid not null,
  company_id uuid not null,
  criterion_id text not null,
  criterion_name text not null,
  weight int not null,
  score int check (score between 1 and 5),
  quote text,
  reason text not null,
  created_at timestamptz not null default now(),
  primary key (interview_id, criterion_id),
  check ((score is null) = (quote is null)),  -- no score without evidence
  foreign key (interview_id, company_id) references public.interviews (id, company_id) on delete cascade
);

-- Decisions and offers ------------------------------------------------------

create table public.decisions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  application_id uuid not null,
  gate int not null check (gate in (1, 2, 3)),
  decision text not null check (decision in ('approve', 'reject')),
  decided_by uuid not null references public.members (id),
  note text,
  created_at timestamptz not null default now(),
  unique (application_id, gate),
  foreign key (application_id, company_id) references public.applications (id, company_id) on delete cascade
);

create table public.offers (
  application_id uuid primary key,
  company_id uuid not null,
  annual_salary int not null check (annual_salary > 0),
  currency text not null default 'INR',
  joining_date date not null,
  letter_text text not null default '',
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'declined')),
  sent_at timestamptz,
  answered_at timestamptz,
  foreign key (application_id, company_id) references public.applications (id, company_id) on delete cascade
);

-- Onboarding ----------------------------------------------------------------

create table public.onboarding (
  application_id uuid primary key,
  company_id uuid not null,
  start_date date not null,
  day1_plan text not null default '',
  foreign key (application_id, company_id) references public.applications (id, company_id) on delete cascade
);

create table public.onboarding_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  application_id uuid not null,
  position int not null,
  kind text not null check (kind in ('document', 'form', 'policy', 'task')),
  title text not null,
  help text not null default '',
  needs_last4 boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'submitted', 'done')),
  document_path text,
  last4 text check (last4 ~ '^[0-9A-Za-z]{4}$'),
  form_data jsonb,
  signed_at timestamptz,
  updated_at timestamptz not null default now(),
  foreign key (application_id, company_id) references public.applications (id, company_id) on delete cascade
);

create table public.handbook_sections (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies on delete cascade,
  position int not null default 0,
  title text not null,
  body text not null,
  search tsvector generated always as
    (setweight(to_tsvector('english', title), 'A') || to_tsvector('english', body)) stored
);
create index on public.handbook_sections using gin (search);

create table public.buddy_messages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  application_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (length(content) between 1 and 4000),
  citations jsonb not null default '[]',
  created_at timestamptz not null default now(),
  foreign key (application_id, company_id) references public.applications (id, company_id) on delete cascade
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  application_id uuid not null,
  audience text not null check (audience in ('hr', 'candidate')),
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (application_id, company_id) references public.applications (id, company_id) on delete cascade
);

-- ML scores are written by `npm run ml:score` and are advisory only.
create table public.ml_scores (
  application_id uuid primary key,
  company_id uuid not null,
  score numeric(4, 3) not null check (score between 0 and 1),
  model_version text not null,
  foreign key (application_id, company_id) references public.applications (id, company_id) on delete cascade
);

-- One row per job, application or interview. Lets the API return an object instead of a list.
alter table public.job_notes add unique (job_id, company_id);
alter table public.rubrics add unique (job_id, company_id);
alter table public.cv_texts add unique (application_id, company_id);
alter table public.cv_redactions add unique (application_id, company_id);
alter table public.screenings add unique (application_id, company_id);
alter table public.offers add unique (application_id, company_id);
alter table public.onboarding add unique (application_id, company_id);
alter table public.ml_scores add unique (application_id, company_id);
alter table public.interview_plans add unique (interview_id, company_id);

-- Audit log -----------------------------------------------------------------
-- No foreign key on application or job: the history must outlive what it describes.

create table public.audit_log (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies on delete cascade,
  application_id uuid,
  job_id uuid,
  actor_kind text not null check (actor_kind in ('user', 'ai', 'candidate', 'system')),
  actor_name text not null,
  actor_user uuid,
  action text not null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

-- Allowed stage changes. Reference data, the same for every company.
create table public.stage_moves (
  from_stage public.app_stage not null,
  to_stage public.app_stage not null,
  actor text not null check (actor in ('hr_admin', 'ai_agent', 'candidate')),
  gate int,
  decision text,
  primary key (from_stage, to_stage, actor)
);

insert into public.stage_moves (from_stage, to_stage, actor, gate, decision) values
  ('applied', 'screened', 'ai_agent', null, null),
  ('screened', 'interview_invited', 'hr_admin', 1, 'approve'),
  ('screened', 'rejected', 'hr_admin', 1, 'reject'),
  ('interview_invited', 'interviewed', 'ai_agent', null, null),
  ('interview_invited', 'interviewed', 'hr_admin', null, null),
  ('interviewed', 'offer_drafted', 'hr_admin', 2, 'approve'),
  ('interviewed', 'rejected', 'hr_admin', 2, 'reject'),
  ('offer_drafted', 'offer_sent', 'hr_admin', 3, 'approve'),
  ('offer_drafted', 'rejected', 'hr_admin', 3, 'reject'),
  ('offer_sent', 'onboarding', 'candidate', null, null),
  ('offer_sent', 'offer_declined', 'candidate', null, null),
  ('onboarding', 'joined', 'hr_admin', null, null);
insert into public.stage_moves (from_stage, to_stage, actor)
  select s, 'withdrawn', 'candidate' from unnest(array[
    'applied', 'screened', 'interview_invited', 'interviewed', 'offer_drafted', 'offer_sent', 'onboarding'
  ]::public.app_stage[]) s;

-- Indexes for the policy checks and the usual lookups
create index on public.jobs (company_id, status);
create index on public.applications (company_id, stage);
create index on public.applications (candidate_id);
create index on public.candidates (user_id);
create index on public.agent_runs (application_id);
create index on public.agent_runs (job_id);
create index on public.audit_log (company_id, created_at desc);
create index on public.audit_log (application_id, created_at);
create index on public.onboarding_items (application_id, position);
create index on public.buddy_messages (application_id, created_at);
create index on public.notifications (company_id, created_at desc);
