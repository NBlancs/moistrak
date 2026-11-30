-- =============================================================================
-- Supabase Cron: drives the virtual ESP32 and keeps tables small.
--
-- Pause the simulation:  select cron.alter_job((select jobid from cron.job where jobname = 'moistrak-sim-tick'), active := false);
-- Resume it:             select cron.alter_job((select jobid from cron.job where jobname = 'moistrak-sim-tick'), active := true);
-- =============================================================================

create extension if not exists pg_cron;

-- One simulated sensor reading per zone every 5 seconds.
select cron.schedule('moistrak-sim-tick', '5 seconds', 'select private.sim_tick()');

-- Retention: readings 14 days, notifications 30 days, watering history 90 days, cron log 2 hours.
select cron.schedule('moistrak-cleanup', '17 * * * *', 'select private.cleanup()');
