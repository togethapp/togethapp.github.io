-- Les rappels partent-ils vraiment ? Lu par .github/workflows/controle-rappels.yml.
-- Lecture seule : ne demande aucun rappel, regarde seulement ce que la tâche
-- « together-rappels » (supabase/rappels.sql) a fait. Le journal des courses est
-- public : des comptes, des heures et des codes, jamais le contenu des réponses.
--
-- Une ligne par constat : « ok » ou « PANNE ». pg_net ne garde ses réponses que
-- six heures ; pg_cron garde ses passages sept jours. Seule cette tâche se sert
-- de pg_net dans la base : toutes les réponses sont les siennes.
begin read only;
with job as (
  select jobid, active from cron.job where jobname = 'together-rappels'
), runs as (
  select d.status, d.start_time from cron.job_run_details d join job using (jobid)
   where d.start_time > now() - interval '24 hours'
), gaps as (
  -- The time since the previous run, and since the last one.
  select max(at - before) as longest from (
    select at, lag(at) over (order by at) as before
      from (select start_time as at from runs union all select now()) s) g
), run_facts as (
  select count(*) as n, count(*) filter (where status = 'failed') as failed, max(start_time) as last from runs
), answers as (
  select id, status_code, created from net._http_response where created > now() - interval '6 hours'
), answer_facts as (
  select count(*) as n, count(*) filter (where status_code is distinct from 200) as bad, max(created) as last,
         (select string_agg(coalesce(status_code::text, 'sans réponse'), ', ' order by id desc)
            from (select id, status_code from answers order by id desc limit 3) l) as latest,
         (select bool_and(status_code is distinct from 200)
            from (select status_code from answers order by id desc limit 3) l) as down
    from answers
)
select case when bad then 'PANNE' else 'ok' end || ' : ' || said from (
  select 1 as rank, not coalesce((select active from job), false) as bad,
         case when not exists (select 1 from job) then 'la tâche together-rappels n''existe pas dans la base'
              when (select active from job) then 'la tâche together-rappels est active'
              else 'la tâche together-rappels est arrêtée' end as said
  union all
  -- Every five minutes is asked; half an hour without a run is a real hole.
  select 2, n = 0 or longest > interval '30 minutes' or failed * 10 > n,
         format('%s passages en 24 h, %s en échec, dernier à %s, plus long trou %s min', n, failed,
                coalesce(to_char(last at time zone 'Europe/Paris', 'HH24:MI'), 'jamais'),
                coalesce(round(extract(epoch from longest) / 60)::text, '-'))
    from run_facts, gaps
  union all
  -- One lost answer is no alarm: three in a row, or more than one in ten, is.
  select 3, n = 0 or down or last < now() - interval '30 minutes' or bad * 10 > n,
         format('%s réponses en 6 h, %s autres que 200, dernière à %s, trois dernières : %s', n, bad,
                coalesce(to_char(last at time zone 'Europe/Paris', 'HH24:MI'), 'jamais'), coalesce(latest, 'aucune'))
    from answer_facts
) facts order by rank;
rollback;
