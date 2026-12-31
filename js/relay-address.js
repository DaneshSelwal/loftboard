/* The single place where Loftboard reads the relay address for "one link" sharing,
   for example 'https://loftboard-relay.your-name.workers.dev'.
   While it is empty, the app offers direct invites only.
   How to deploy the relay on Cloudflare's free plan: relay/README.md */
window.LB.RELAY = window.LOFTBOARD_RELAY || '';
