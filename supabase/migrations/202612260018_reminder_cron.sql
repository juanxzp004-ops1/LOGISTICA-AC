-- Programa el recordatorio diario de trials por vencer (pg_cron -> Edge Function).
begin;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'trial-reminder-daily') then
    perform cron.unschedule('trial-reminder-daily');
  end if;
  perform cron.schedule('trial-reminder-daily', '0 9 * * *',
    $cron$select net.http_post(url := 'https://bxgcqkeyhpfyjdistjqk.supabase.co/functions/v1/trial-reminder', headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','cron_prod_4f2c8a1e9b6d3c7e'), body := '{}'::jsonb);$cron$
  );
end;
$$;

commit;
