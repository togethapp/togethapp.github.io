-- Les rappels, demandés par la base elle-même toutes les cinq minutes.
--
-- Supabase → SQL Editor → New query → collez tout ce fichier → Run.
-- Réponse attendue : une ligne, « together-rappels », « */5 * * * * », true.
--
-- Sans danger à repasser : une tâche du même nom est remplacée, pas doublée.
-- La clé est la clé publique de src/config.js, celle que toute page de l'app
-- porte déjà ; un test vérifie que l'adresse et la clé sont les mêmes.
-- Pour arrêter : select cron.unschedule('together-rappels');
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- La fonction « notifier » demande à la base ce qui est dû, et l'envoie.
select cron.schedule('together-rappels', '*/5 * * * *', $job$
  select net.http_post(
    url := 'https://ikndckzjhhdlnwtvfkvx.supabase.co/functions/v1/notifier',
    body := '{"action":"remind"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', k, 'Authorization', 'Bearer ' || k),
    timeout_milliseconds := 30000)
  from (values ('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlrbmRja3pqaGhkbG53dHZma3Z4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk4NDMzMDEsImV4cCI6MjEwNTQxOTMwMX0.k1LVHl9LrJAVkN99YnIVDQ4493ol0fSZr12qrFglEiM')) as cle(k)
$job$);

-- Le journal des passages ne se vide pas tout seul : une semaine suffit.
select cron.schedule('together-rappels-journal', '17 3 * * *', $job$
  delete from cron.job_run_details where end_time < now() - interval '7 days'
$job$);

select jobname, schedule, active from cron.job where jobname = 'together-rappels';
