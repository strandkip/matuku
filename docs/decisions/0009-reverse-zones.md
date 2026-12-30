# 0009. Reverse zones among the domains that we watch

- **Status:** Accepted (Joe, 30 December 2026)
- **Recorded:** 30 December 2026

## Decision

A domain that we watch (decision 0008) may be a reverse zone, below
in-addr.arpa or ip6.arpa. We show it under the zone that has its DS record, and
the Regional Internet Registry (RIR) that runs that zone. It is never evidence
for .arpa.

- **The DNS says which zone it is.** It is the one that signed the DS record
  or, if there is none, whose SOA record the answer has. Nobody keeps a list.
  The proof is the same as for any other domain.
- **IANA says who runs it**, in its registries of IPv4 and IPv6 addresses. We
  fetch them once a day, if there is a reverse zone in the list.
- **Only an RIR's own zones count.** The zone has to be delegated from
  in-addr.arpa or ip6.arpa itself, and IANA has to have its addresses under an
  RIR. A DS record in a provider's zone, or below a company's own /8, says
  nothing of an RIR. The lookup fails, and `/status` says why.
- **We say where the DS record is published, not who accepted it.** When
  addresses move from one RIR to another, the first still publishes their DS
  records, on the word of the second. "In 6.0.1.0.0.2.ip6.arpa, run by RIPE NCC"
  is true either way.
- **They are kept apart from TLDs.** They are in no total, share or grid, and
  not on .arpa's page. The page of domains has them, and a pair's page has a
  short list of its own for them.

## Reason

People can choose the DS records of a reverse zone, as they can for a domain,
and the RIRs have rules of their own for what they take. The first one offered
to us, in pull request 49, was in RIPE NCC's part of ip6.arpa.

## Left for later

Working out which RIR accepted a DS record for addresses that have moved. The
RIRs' specification for that exchange, "inter-RIR zonelets", has the files on
public FTP. We have not checked that all five publish them.
