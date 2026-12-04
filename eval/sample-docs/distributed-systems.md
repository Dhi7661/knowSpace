# Distributed Systems Fundamentals

## CAP Theorem and Consistency

The CAP theorem states that during a network partition (P), a distributed data store must choose between strong linearizable consistency (C) and high availability (A) for every request. Because network partitions cannot be prevented on real networks, practical systems choose either CP (rejecting writes on the minority side) or AP (accepting writes and reconciling conflicts later).

Eventual consistency allows replicas to diverge temporarily while writes propagate asynchronously, guaranteeing that if no new updates arrive, all replicas eventually converge to the same value.

## Leader Election and Consensus

Consensus protocols such as Raft elect a single cluster leader per term using randomized election timeouts and majority quorums (`floor(N / 2) + 1`). Log entries are replicated from the leader to followers and become committed only once a majority of nodes persist them to stable storage.

Split-brain occurs when two partitions each believe they hold an active leader; majority quorum rules prevent dual commitment because two disjoint subsets cannot both hold a strict majority of nodes.

## Replication Lag and Read-Your-Writes

Asynchronous read replicas reduce primary database load, but replication lag causes stale reads when a client queries a replica milliseconds after writing to the primary. Read-your-writes consistency resolves this by routing a user's recent reads to the primary or tracking commit LSN watermarks until the replica catches up.

## Rate Limiting and Idempotency

Token-bucket rate limiters refill tokens at a steady per-minute rate while permitting short bursts up to the bucket capacity. Sliding-window counters prevent boundary spikes that fixed-minute windows suffer from at clock rollovers. When upstream APIs return HTTP 429 Too Many Requests with a `retryDelay`, clients should sleep until the quota window resets rather than retrying immediately in tight loops.

Idempotency ensures that retrying an operation with the same deduplication key produces the exact same end state without creating duplicate records. Content-addressable SHA-256 hashes let upload endpoints reject duplicate files with HTTP 409 Conflict before storing extra copies.

