# Beta 88 acceptance checklist

## Before publishing

- Run `npm run verify` in the installed checkout with real dependencies. Confirm zero failures.
- Start Electron. Verify a normal sighted session's existing layout, vitals, map, commands and communication.
- Connect to the test server and test one Native Reader (macOS VoiceOver, Windows NVDA/JAWS as available) and NF Voice separately. Test with actual audio hardware; the automated checks simulate the presentation backends.
- Confirm ordinary received text remains in Main review; SSF, gossip and tell each retain one canonical entry for matching GMCP/text twins; deliberately repeated messages remain distinct.
- Configure a custom review category, use previous/next and confirm no focus or draft loss. Check `#a11y` and `#review help` discoverability.
- Test `#watch`, `#recap`, `#narrate`, `#bookmark`, `#compare`, `#activity`, `#lens`, `#explore`, `#spatial`, `#lanes`, `#catchup` and `#flight` with the Reader guide. Check health/priority/tell alerts under held routine lanes; explicit review and manual compass scans must remain usable.
- For Flight Recorder: `#flight on`, reproduce a held routine alert and repeated history selection, `#flight off`, `#flight why`, `#flight recent`, `#flight copy`. Inspect clipboard for metadata only; confirm no private message, names, command or settings identifiers. Verify clear, secure-input reset, identity change and tab separation.
- Confirm both package.json and package-lock.json report 0.3.1-beta.88. Commit the tested source, then create and push a matching version tag only after acceptance. The GitHub release pipeline builds and publishes the platform assets; inspect build results and website download links instead of assuming a successful tag equals a published release.

Existing release infrastructure and native bridge packaging remain unchanged. The record does not prove actual audible delivery. No changes need to be deployed to the MUD source.
