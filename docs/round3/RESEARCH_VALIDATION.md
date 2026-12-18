# Research Validation

`api/research.js` keeps the Olostep key server-side, bounds query length and upstream time, performs a bounded retry policy, filters unsafe URL schemes, deduplicates/canonicalizes results, ranks sources, limits result counts, and reports partial/empty results explicitly. Research is optional and the agent flow tests ensure unavailable research is not silently fabricated or retried with a rewritten query.

The completed proxy HTTP suite passed 42 checks with 0 failures and 0 unhandled handler exceptions. Mocked cases exercised successful links, malformed/empty results, unsafe URLs, duplicate ranking, authorization/rate-limit errors, partial results, timeout behavior, and no retry for potentially billable 5xx requests. Live Olostep access was not tested; credentials were unavailable/not requested from the environment.

Retrieved content remains untrusted. Source metadata is evidence of retrieval, not proof that the source is authoritative or that its claims are correct. The report implementation only accepts caller-supplied source records and explicitly labels absence of research.
