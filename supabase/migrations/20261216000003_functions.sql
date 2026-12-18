-- Every change that needs more than a simple insert goes through one of these.
-- They return { ok, reason } instead of raising, so a refused attempt is still logged.

-- Audit log -------------------------------------------------------------------

create function private.log(
  p_company uuid, p_application uuid, p_job uuid, p_action text,
  p_before jsonb default null, p_after jsonb default null, p_agent text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members; v_candidate text;
begin
  select * into m from public.members where user_id = auth.uid() and company_id = p_company;
  if m.id is null then
    select full_name into v_candidate from public.candidates where user_id = auth.uid() and company_id = p_company;
  end if;
  insert into public.audit_log (company_id, application_id, job_id, actor_kind, actor_name, actor_user, action, before, after)
  values (p_company, p_application, p_job,
    case when m.role = 'ai_agent' then 'ai' when m.id is not null then 'user'
         when v_candidate is not null then 'candidate' else 'system' end,
    case when m.role = 'ai_agent' then coalesce(p_agent, m.full_name) else coalesce(m.full_name, v_candidate, 'System') end,
    auth.uid(), p_action, p_before, p_after);
end $$;

create function private.refuse_edit() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'The audit log cannot be edited'; end $$;
create trigger no_edits before update on public.audit_log for each row execute function private.refuse_edit();

-- Jobs --------------------------------------------------------------------------

create function private.guard_job() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    if not ((old.status, new.status) in (('draft', 'open'), ('open', 'closed'), ('closed', 'open'))) then
      raise exception 'A job cannot go from % to %', old.status, new.status;
    end if;
    if new.status = 'open' then
      if length(new.jd_text) < 50 or not exists (select 1 from public.rubrics where job_id = new.id) then
        raise exception 'A job needs a description and a rubric before it is published';
      end if;
      new.published_at := coalesce(new.published_at, now());
    end if;
    perform private.log(new.company_id, null, new.id, 'job.' || new.status,
      jsonb_build_object('status', old.status), jsonb_build_object('status', new.status, 'title', new.title));
  elsif old.status <> 'draft' and new.jd_text is distinct from old.jd_text then
    raise exception 'A published job description cannot change';
  end if;
  return new;
end $$;
create trigger guard before update on public.jobs for each row execute function private.guard_job();

create function private.log_job() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.log(new.company_id, null, new.id, 'job.created', null, jsonb_build_object('title', new.title));
  return new;
end $$;
create trigger log_created after insert on public.jobs for each row execute function private.log_job();

-- Applying ----------------------------------------------------------------------

create function public.submit_application(p_job uuid, p_full_name text, p_phone text, p_consent boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare j public.jobs; c public.candidates; a public.applications;
begin
  if auth.uid() is null then return '{"ok": false, "reason": "sign_in"}'; end if;
  select * into j from public.jobs where id = p_job and status = 'open';
  if j.id is null then return '{"ok": false, "reason": "job_closed"}'; end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then
    return '{"ok": false, "reason": "staff_account"}';
  end if;

  insert into public.candidates (company_id, user_id, full_name, email, phone)
  values (j.company_id, auth.uid(), trim(p_full_name), (select email from auth.users where id = auth.uid()), trim(p_phone))
  on conflict (company_id, user_id) do update set phone = excluded.phone
  returning * into c;

  select * into a from public.applications where job_id = p_job and candidate_id = c.id for update;
  if a.id is null then
    insert into public.applications (company_id, job_id, candidate_id, consent, consent_at)
    values (j.company_id, p_job, c.id, coalesce(p_consent, false), case when p_consent then now() end) returning * into a;
    perform private.log(a.company_id, a.id, a.job_id, 'application.received', null,
      jsonb_build_object('consent', a.consent, 'job', j.title));
  elsif a.cv_path is not null or a.stage <> 'applied' then
    return jsonb_build_object('ok', false, 'reason', 'already_applied', 'application_id', a.id);
  elsif p_consent and not a.consent then  -- they said no before and have changed their mind
    update public.applications set consent = true, consent_at = now() where id = a.id returning * into a;
    perform private.log(a.company_id, a.id, a.job_id, 'application.consent_given');
  end if;
  return jsonb_build_object('ok', true, 'application_id', a.id, 'company_id', a.company_id, 'consent', a.consent);
end $$;

-- The server extracts and redacts the CV, then saves it as the AI agent account,
-- so a candidate cannot submit their own "redacted" text.
create function public.save_cv(
  p_application uuid, p_path text, p_original text, p_redacted text, p_removed jsonb, p_flags jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.applications;
begin
  select * into a from public.applications where id = p_application for update;
  if a.id is null or not private.has_role(a.company_id, 'ai_agent') then return '{"ok": false, "reason": "not_found"}'; end if;
  if not a.consent then return '{"ok": false, "reason": "no_consent"}'; end if;
  if a.cv_path is not null then return '{"ok": false, "reason": "already_saved"}'; end if;
  if p_path not like a.company_id || '/' || a.id || '/%' then return '{"ok": false, "reason": "bad_path"}'; end if;
  insert into public.cv_texts (application_id, company_id, original_text) values (a.id, a.company_id, p_original);
  insert into public.cv_redactions (application_id, company_id, redacted_text, removed, flags)
  values (a.id, a.company_id, p_redacted, p_removed, p_flags);
  update public.applications set cv_path = p_path where id = a.id;
  perform private.log(a.company_id, a.id, a.job_id, 'cv.redacted', null,
    jsonb_build_object('removed', p_removed, 'flags', jsonb_array_length(p_flags)), 'Redactor');
  return '{"ok": true}';
end $$;

-- Evidence: a quote must be in the source, word for word --------------------------

create function private.check_screening() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_text text; e jsonb;
begin
  select redacted_text into v_text from public.cv_redactions where application_id = new.application_id;
  for e in select * from jsonb_array_elements(new.criteria || new.must_haves || jsonb_build_array(new.transferable)) loop
    if jsonb_typeof(e) = 'object' then
      if coalesce(e ->> 'quote', '') = '' then
        if (e ->> 'score') is not null or coalesce((e ->> 'met')::boolean, false) then
          raise exception 'A score needs a quote from the CV';
        end if;
      elsif coalesce(position(e ->> 'quote' in v_text), 0) = 0 then
        raise exception 'Quote not found in the CV: %', left(e ->> 'quote', 80);
      end if;
    end if;
  end loop;
  if new.recommendation = 'reject' and jsonb_typeof(new.transferable) = 'object' then
    raise exception 'A candidate with transferable experience must be held for human review, not rejected';
  end if;
  perform private.log(new.company_id, new.application_id, null, 'screening.saved', null,
    jsonb_build_object('recommendation', new.recommendation, 'score', new.score,
                       'ai_recommendation', new.ai_recommendation), 'Screener');
  return new;
end $$;
create trigger check_evidence before insert on public.screenings for each row execute function private.check_screening();

create function private.check_interview_score() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.quote is not null and not exists (
    select 1 from public.interview_turns
    where interview_id = new.interview_id and speaker = 'candidate' and position(new.quote in content) > 0
  ) then raise exception 'Quote not found in the candidate''s answers'; end if;
  return new;
end $$;
create trigger check_evidence before insert on public.interview_scores for each row execute function private.check_interview_score();

-- Interviews ----------------------------------------------------------------------

-- Creates the private link, or replaces the current one.
create function public.issue_interview(p_application uuid, p_token_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.applications; v_id uuid; v_old int;
begin
  select * into a from public.applications where id = p_application for update;
  if a.id is null or not private.has_role(a.company_id, 'hr_admin') then return '{"ok": false, "reason": "not_found"}'; end if;
  if a.stage <> 'interview_invited' then return '{"ok": false, "reason": "wrong_stage"}'; end if;
  if exists (select 1 from public.interviews where application_id = a.id and status = 'completed') then
    return '{"ok": false, "reason": "already_completed"}';
  end if;
  update public.interviews set status = 'replaced' where application_id = a.id and status <> 'replaced';
  get diagnostics v_old = row_count;
  insert into public.interviews (company_id, application_id, token_hash) values (a.company_id, a.id, p_token_hash) returning id into v_id;
  insert into public.notifications (company_id, application_id, audience, message)
  values (a.company_id, a.id, 'candidate', 'You are invited to a short text interview.');
  perform private.log(a.company_id, a.id, a.job_id, case when v_old > 0 then 'interview.link_replaced' else 'interview.link_created' end);
  return jsonb_build_object('ok', true, 'interview_id', v_id);
end $$;

create function public.start_interview(p_interview uuid, p_consent boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i public.interviews;
begin
  select * into i from public.interviews where id = p_interview for update;
  if i.id is null or not private.owns_app(i.application_id) then return '{"ok": false, "reason": "not_found"}'; end if;
  if i.status = 'in_progress' then return '{"ok": true}'; end if;
  if i.status <> 'invited' or private.app_stage(i.application_id) <> 'interview_invited' then
    return '{"ok": false, "reason": "link_used"}';
  end if;
  if not coalesce(p_consent, false) then return '{"ok": false, "reason": "no_consent"}'; end if;
  update public.interviews set status = 'in_progress', consent_at = now(), started_at = now(),
    deadline = now() + interval '20 minutes' where id = i.id;
  perform private.log(i.company_id, i.application_id, null, 'interview.started');
  return '{"ok": true}';
end $$;

create function public.save_ai_turn(p_interview uuid, p_question_no int, p_follow_up boolean, p_text text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i public.interviews; t public.interview_turns;
begin
  select * into i from public.interviews where id = p_interview for update;
  if i.id is null or not private.has_role(i.company_id, 'ai_agent') then return '{"ok": false, "reason": "not_found"}'; end if;
  if i.status <> 'in_progress' or now() > i.deadline then return '{"ok": false, "reason": "interview_over"}'; end if;
  select * into t from public.interview_turns where interview_id = i.id order by turn_no desc limit 1;
  if t.speaker = 'ai' then return '{"ok": false, "reason": "waiting_for_candidate"}'; end if;
  if p_question_no > 7 or (p_follow_up and exists (
    select 1 from public.interview_turns where interview_id = i.id and question_no = p_question_no and is_follow_up)) then
    return '{"ok": false, "reason": "too_many_questions"}';
  end if;
  insert into public.interview_turns (company_id, interview_id, turn_no, speaker, question_no, is_follow_up, content)
  values (i.company_id, i.id, coalesce(t.turn_no, 0) + 1, 'ai', p_question_no, p_follow_up, p_text);
  return '{"ok": true}';
end $$;

create function public.submit_interview_answer(p_interview uuid, p_text text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i public.interviews; t public.interview_turns;
begin
  select * into i from public.interviews where id = p_interview for update;
  if i.id is null or not private.owns_app(i.application_id) then return '{"ok": false, "reason": "not_found"}'; end if;
  if i.status <> 'in_progress' then return '{"ok": false, "reason": "interview_over"}'; end if;
  if now() > i.deadline then return '{"ok": false, "reason": "time_up"}'; end if;
  if length(trim(coalesce(p_text, ''))) not between 1 and 4000 then return '{"ok": false, "reason": "bad_length"}'; end if;
  select * into t from public.interview_turns where interview_id = i.id order by turn_no desc limit 1;
  if t.speaker is distinct from 'ai' then return '{"ok": false, "reason": "no_open_question"}'; end if;
  insert into public.interview_turns (company_id, interview_id, turn_no, speaker, question_no, is_follow_up, content)
  values (i.company_id, i.id, t.turn_no + 1, 'candidate', t.question_no, t.is_follow_up, trim(p_text));
  return '{"ok": true}';
end $$;

create function public.finish_interview(p_interview uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i public.interviews;
begin
  select * into i from public.interviews where id = p_interview for update;
  if i.id is null or not private.has_role(i.company_id, 'ai_agent') then return '{"ok": false, "reason": "not_found"}'; end if;
  if i.status = 'completed' then return '{"ok": true}'; end if;
  if i.status <> 'in_progress' then return '{"ok": false, "reason": "interview_over"}'; end if;
  update public.interviews set status = 'completed', finished_at = now() where id = i.id;
  perform private.log(i.company_id, i.application_id, null, 'interview.finished', null, null, 'Interviewer');
  return '{"ok": true}';
end $$;

create function public.request_human_interview(p_interview uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i public.interviews; v_name text;
begin
  select * into i from public.interviews where id = p_interview for update;
  if i.id is null or not private.owns_app(i.application_id) then return '{"ok": false, "reason": "not_found"}'; end if;
  if i.status not in ('invited', 'in_progress') then return '{"ok": false, "reason": "interview_over"}'; end if;
  update public.interviews set status = 'human_requested', finished_at = now() where id = i.id;
  select c.full_name into v_name from public.candidates c join public.applications a on a.candidate_id = c.id where a.id = i.application_id;
  insert into public.notifications (company_id, application_id, audience, message)
  values (i.company_id, i.application_id, 'hr', v_name || ' asked for a human interview.');
  perform private.log(i.company_id, i.application_id, null, 'interview.human_requested');
  return '{"ok": true}';
end $$;

-- Offers ----------------------------------------------------------------------------

create function private.guard_offer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.has_role(new.company_id, 'ai_agent') and (new.annual_salary, new.currency, new.joining_date)
     is distinct from (old.annual_salary, old.currency, old.joining_date) then
    raise exception 'Only HR sets the salary and joining date';
  end if;
  return new;
end $$;
create trigger guard before update on public.offers for each row execute function private.guard_offer();

-- The only way to change a stage ------------------------------------------------------

create function private.start_onboarding(a public.applications) returns void
language plpgsql security definer set search_path = '' as $$
declare v_date date;
begin
  select joining_date into v_date from public.offers where application_id = a.id;
  insert into public.onboarding (application_id, company_id, start_date, day1_plan) values (a.id, a.company_id, v_date,
    E'9:30  Meet your manager\n10:00  Laptop and account setup\n11:30  Team introductions\n13:00  Lunch with your buddy\n14:30  Walk through your first-week goals\n16:30  Check-in: questions so far');
  insert into public.onboarding_items (company_id, application_id, position, kind, title, help, needs_last4) values
    (a.company_id, a.id, 1, 'document', 'PAN card', 'A clear photo or PDF. We keep only the last 4 characters on screen.', true),
    (a.company_id, a.id, 2, 'document', 'Aadhaar card', 'Use the masked Aadhaar if you have it.', true),
    (a.company_id, a.id, 3, 'document', 'Bank proof', 'A cancelled cheque or the first page of your passbook.', true),
    (a.company_id, a.id, 4, 'form', 'Emergency contact', 'Someone we can call if you are unwell at work.', false),
    (a.company_id, a.id, 5, 'policy', 'Code of conduct', 'Read it in the handbook, then sign.', false),
    (a.company_id, a.id, 6, 'policy', 'Leave and working hours', 'Read it in the handbook, then sign.', false),
    (a.company_id, a.id, 7, 'task', 'Read the Day-1 plan', 'It is on this page.', false);
end $$;

create function public.move_application(p_application uuid, p_to public.app_stage, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.applications; m public.members; v_actor text; r public.stage_moves; v_reason text;
begin
  select * into a from public.applications where id = p_application for update;
  if a.id is null then return '{"ok": false, "reason": "not_found"}'; end if;
  select * into m from public.members where user_id = auth.uid() and company_id = a.company_id;
  v_actor := coalesce(m.role::text, case when private.owns_app(a.id) then 'candidate' end);
  if v_actor is null then return '{"ok": false, "reason": "not_found"}'; end if;

  select * into r from public.stage_moves where from_stage = a.stage and to_stage = p_to and actor = v_actor;
  if r.actor is null then
    v_reason := 'not_allowed';
  elsif p_to = 'screened' then
    if not a.consent then v_reason := 'no_consent';
    elsif a.cv_path is null then v_reason := 'no_cv';
    elsif not exists (select 1 from public.screenings where application_id = a.id) then v_reason := 'not_screened';
    end if;
  elsif p_to = 'interviewed' and v_actor = 'ai_agent' then
    if not exists (select 1 from public.interviews i join public.interview_scores s on s.interview_id = i.id
                   where i.application_id = a.id and i.status = 'completed') then v_reason := 'interview_not_finished'; end if;
  elsif p_to = 'interviewed' then
    if not exists (select 1 from public.interviews where application_id = a.id and status = 'human_requested') then
      v_reason := 'human_interview_not_requested';
    elsif length(trim(coalesce(p_note, ''))) < 10 then v_reason := 'notes_needed';
    end if;
  elsif p_to = 'offer_sent' then
    if not exists (select 1 from public.offers where application_id = a.id and status = 'draft' and length(letter_text) > 50) then
      v_reason := 'no_letter'; end if;
  elsif p_to = 'joined' then
    if exists (select 1 from public.onboarding_items where application_id = a.id and status <> 'done') then
      v_reason := 'checklist_incomplete'; end if;
  end if;

  if v_reason is not null then
    perform private.log(a.company_id, a.id, a.job_id, 'stage.refused',
      jsonb_build_object('stage', a.stage), jsonb_build_object('stage', p_to, 'reason', v_reason));
    return jsonb_build_object('ok', false, 'reason', v_reason);
  end if;

  if r.gate is not null then
    insert into public.decisions (company_id, application_id, gate, decision, decided_by, note)
    values (a.company_id, a.id, r.gate, r.decision, m.id, nullif(trim(p_note), ''));
  end if;

  -- What we told them before is out of date now
  update public.notifications set read_at = now() where application_id = a.id and audience = 'candidate' and read_at is null;

  if p_to = 'interviewed' and v_actor = 'hr_admin' then
    insert into public.interview_plans (interview_id, company_id, human_notes)
      select id, company_id, trim(p_note) from public.interviews where application_id = a.id and status = 'human_requested'
      on conflict (interview_id) do update set human_notes = excluded.human_notes;
  elsif p_to = 'offer_sent' then
    update public.offers set status = 'sent', sent_at = now() where application_id = a.id;
    insert into public.notifications (company_id, application_id, audience, message)
    values (a.company_id, a.id, 'candidate', 'You have an offer. Open it to read the letter.');
  elsif p_to = 'onboarding' then
    update public.offers set status = 'accepted', answered_at = now() where application_id = a.id;
    perform private.start_onboarding(a);
  elsif p_to = 'offer_declined' then
    update public.offers set status = 'declined', answered_at = now() where application_id = a.id;
  elsif p_to = 'withdrawn' then
    update public.interviews set status = 'replaced' where application_id = a.id and status in ('invited', 'in_progress');
  end if;

  update public.applications set stage = p_to, stage_changed_at = now() where id = a.id;
  perform private.log(a.company_id, a.id, a.job_id, 'stage.changed', jsonb_build_object('stage', a.stage),
    jsonb_strip_nulls(jsonb_build_object('stage', p_to, 'gate', r.gate, 'decision', r.decision, 'note', nullif(trim(p_note), ''))),
    case p_to when 'screened' then 'Screener' when 'interviewed' then 'Interviewer' end);
  if v_actor = 'candidate' then
    insert into public.notifications (company_id, application_id, audience, message)
      select a.company_id, a.id, 'hr', c.full_name || case p_to when 'onboarding' then ' accepted the offer.'
        when 'offer_declined' then ' declined the offer.' else ' withdrew.' end
      from public.candidates c where c.id = a.candidate_id;
  end if;
  return '{"ok": true}';
end $$;

-- Onboarding ----------------------------------------------------------------------------

create function public.submit_onboarding_item(
  p_item uuid, p_path text default null, p_last4 text default null, p_form jsonb default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.onboarding_items; v_done boolean;
begin
  select * into t from public.onboarding_items where id = p_item for update;
  if t.id is null or not private.owns_app(t.application_id) then return '{"ok": false, "reason": "not_found"}'; end if;
  if private.app_stage(t.application_id) <> 'onboarding' or t.status = 'done' then return '{"ok": false, "reason": "closed"}'; end if;
  if t.kind = 'document' and (p_path is null or p_path not like t.company_id || '/' || t.application_id || '/%'
     or not exists (select 1 from storage.objects where bucket_id = 'onboarding' and name = p_path)) then
    return '{"ok": false, "reason": "no_file"}';
  end if;
  if t.needs_last4 and coalesce(p_last4, '') !~ '^[0-9A-Za-z]{4}$' then return '{"ok": false, "reason": "last4_needed"}'; end if;
  if t.kind = 'form' and (p_form is null or pg_column_size(p_form) > 4000) then return '{"ok": false, "reason": "form_needed"}'; end if;
  v_done := t.kind in ('policy', 'task');  -- documents and forms wait for HR to check them
  update public.onboarding_items set status = case when v_done then 'done' else 'submitted' end,
    document_path = case when t.kind = 'document' then p_path end,
    last4 = case when t.needs_last4 then p_last4 end,
    form_data = case when t.kind = 'form' then p_form end,
    signed_at = case when t.kind = 'policy' then now() end, updated_at = now()
  where id = t.id;
  perform private.log(t.company_id, t.application_id, null,
    case t.kind when 'policy' then 'onboarding.signed' else 'onboarding.submitted' end, null, jsonb_build_object('item', t.title));
  return '{"ok": true}';
end $$;

create function public.review_onboarding_item(p_item uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.onboarding_items;
begin
  select * into t from public.onboarding_items where id = p_item for update;
  if t.id is null or not private.has_role(t.company_id, 'hr_admin') then return '{"ok": false, "reason": "not_found"}'; end if;
  if t.status <> 'submitted' then return '{"ok": false, "reason": "nothing_to_review"}'; end if;
  update public.onboarding_items set status = case when p_accept then 'done' else 'pending' end, updated_at = now() where id = t.id;
  if not p_accept then
    insert into public.notifications (company_id, application_id, audience, message)
    values (t.company_id, t.application_id, 'candidate', 'Please send "' || t.title || '" again. HR could not accept it.');
  end if;
  perform private.log(t.company_id, t.application_id, null,
    case when p_accept then 'onboarding.accepted' else 'onboarding.returned' end, null, jsonb_build_object('item', t.title));
  return '{"ok": true}';
end $$;

-- The Buddy can tick off simple tasks. Documents, forms and signatures need a person.
create function public.buddy_mark_item(p_item uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.onboarding_items;
begin
  select * into t from public.onboarding_items where id = p_item for update;
  if t.id is null or not private.has_role(t.company_id, 'ai_agent') then return '{"ok": false, "reason": "not_found"}'; end if;
  if t.kind <> 'task' then return '{"ok": false, "reason": "needs_a_person"}'; end if;
  update public.onboarding_items set status = 'done', updated_at = now() where id = t.id;
  perform private.log(t.company_id, t.application_id, null, 'onboarding.ticked', null, jsonb_build_object('item', t.title), 'Onboarding Buddy');
  return '{"ok": true}';
end $$;

-- Adds rather than sets, because an interview can have two requests running at once.
create function public.add_run_tokens(p_run uuid, p_input int, p_output int) returns void
language sql security invoker set search_path = '' as $$
  update public.agent_runs set input_tokens = input_tokens + p_input, output_tokens = output_tokens + p_output where id = p_run;
$$;

-- Runs with the caller's own permissions, so RLS decides which handbook they can search.
create function public.search_handbook(p_company uuid, p_query text) returns table (id uuid, title text, body text)
language sql stable security invoker set search_path = '' as $$
  select h.id, h.title, h.body from public.handbook_sections h,
    to_tsquery('english', (select coalesce(string_agg(quote_literal(lexeme), ' | '), '')
                           from unnest(to_tsvector('english', p_query)))) q
  where h.company_id = p_company and h.search @@ q
  order by ts_rank(h.search, q) desc limit 4;
$$;

create function public.mark_notification_read(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now() where id = p_id and read_at is null
    and ((audience = 'hr' and private.has_role(company_id, 'hr_admin')) or (audience = 'candidate' and private.owns_app(application_id)));
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on all functions in schema private from public;
-- These write without checking who is asking, so nobody may call them directly.
revoke execute on function private.log(uuid, uuid, uuid, text, jsonb, jsonb, text) from anon, authenticated;
revoke execute on function private.start_onboarding(public.applications) from anon, authenticated;
