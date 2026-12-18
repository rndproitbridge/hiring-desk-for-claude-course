-- One list for the "My interviews" page, so it does not need four queries.
create view public.my_interviews as
  select i.id, i.status, i.created_at, c.full_name, j.title, co.name as company,
         (select t.content from public.interview_turns t where t.interview_id = i.id and t.speaker = 'ai' order by t.turn_no limit 1) as first_question
  from public.interviews i
  join public.applications a on a.id = i.application_id
  join public.candidates c on c.id = a.candidate_id
  join public.jobs j on j.id = a.job_id
  join public.companies co on co.id = i.company_id
  where i.status <> 'replaced';

grant select on public.my_interviews to authenticated;
