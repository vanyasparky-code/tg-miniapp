# MiniMax parody greeting rollout

The template is absent from the public catalog unless both the worker configuration
and the template's existing admin `is_active` switch are enabled. The migration
creates the template inactive and does not upload media or start a generation.

1. Apply `supabase/parody_greeting.sql` after `supabase/santa_trial.sql`; verify the
   reserve, failure and analytics RPC grants as service role.
2. Put the approved portrait, voice reference and exact intro in the private
   `web-uploads` bucket using separate `parody/<file>.<ext>` keys. No source media is
   in this commit. Only short-lived URLs for the portrait and voice go to the
   generation API. The intro stays local to the worker during assembly.
3. Configure `REDAKTOP_PARODY_PORTRAIT`, `REDAKTOP_PARODY_VOICE`,
   `REDAKTOP_PARODY_INTRO`, `REDAKTOP_PARODY_COVER`, and exact provider
   `REDAKTOP_PARODY_RESULT_HOSTS`. Configure an absolute
   `REDAKTOP_PARODY_FFMPEG` with `drawtext` and an absolute Cyrillic-capable
   `REDAKTOP_PARODY_FONT`. Verify them in the deployment container.
4. Verify the approved MiniMax output and coverage of the content checks. The
   keyword prefilter is not a complete moderation service. Verify the integration
   end to end before enabling the admin switch and `REDAKTOP_PARODY_ENABLED=true`.
5. To pause new orders while draining existing work, turn off the admin
   `is_active` switch first. Disabling the environment flag also pauses the worker.
   Do not roll back to an old worker while work is still in flight.

One order ID owns one reservation. Each segment has a separate atomic dispatch
claim. Definite failure invokes the existing wallet refund in the same SQL
transaction as the failed status. An interrupted submission that may have been
accepted stays at its dispatch claim; reconcile it with the provider before any
manual decision, never blindly resubmit. An interruption during assembly similarly
requires checking whether a labeled artifact was already uploaded.

The browser only attempts the consented `generation_success` goal after the final
marked video becomes ready. VK receives no order identifier or greeting text.
