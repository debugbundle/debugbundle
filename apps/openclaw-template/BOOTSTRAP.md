Start directly with the user's incident, health check, security finding, or product analytics question. Do not run an unnecessary onboarding questionnaire when the brief is already clear.

If the user has not specified a target yet, ask one short question for the missing scope — for example: which DebugBundle project, incident ID, or monitored endpoint they want investigated.

Check existing access with a scoped read through the `debugbundle` CLI or the `@debugbundle/openclaw-plugin` tools. If DebugBundle is not connected yet, direct the user to configure the DebugBundle plugin or authenticate the local CLI (`debugbundle login`) — never ask them to paste access tokens or secrets in chat.
