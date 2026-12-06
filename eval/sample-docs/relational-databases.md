# Relational Databases Study Notes

## Keys and Integrity Constraints

A primary key is a column or minimal set of columns that uniquely identifies every row in a relational table and cannot contain NULL values. Every table may have at most one primary key.

A foreign key is a column or set of columns in a child table that references the primary key or a unique key in a parent table. Referential integrity guarantees that every non-null foreign key value matches an existing row in the referenced parent table, preventing orphan records when rows are updated or deleted.

A candidate key is any minimal superkey capable of uniquely identifying rows, while a surrogate key is an artificial system-generated identifier such as a UUID or CUID that carries no business meaning.

## Normalization Forms

First Normal Form (1NF) requires that every column hold atomic, indivisible values and that repeating groups or nested arrays are eliminated from rows.

Second Normal Form (2NF) requires 1NF plus the rule that every non-key attribute is fully functionally dependent on the entire primary key rather than only part of a composite key.

Third Normal Form (3NF) builds on 2NF by removing transitive dependencies, ensuring non-key attributes depend only on candidate keys and not on other non-key attributes. Boyce-Codd Normal Form (BCNF) strengthens 3NF by requiring that for every non-trivial functional dependency X -> Y, the determinant X must be a superkey.

## ACID Transactions

Atomicity ensures that every SQL statement inside a transaction executes as an all-or-nothing unit; if any operation fails, the database rolls back every partial change.

Consistency guarantees that a transaction moves the database from one valid state satisfying all schema constraints, triggers, and foreign keys to another valid state.

Isolation controls how concurrent transactions observe in-flight changes, preventing dirty reads and lost updates through isolation levels such as Read Committed and Serializable.

Durability ensures that once a transaction commits, its changes survive crashes or power loss because write-ahead log (WAL) records are flushed to persistent disk.

## Indexes and Query Execution

A B-tree index maintains keys in sorted balanced tree pages, making equality lookups, range scans (`BETWEEN`, `<`, `>`), and sorted `ORDER BY` queries run in O(log N) time. However, every `INSERT`, `UPDATE`, and `DELETE` must also update associated indexes, adding write overhead.

PostgreSQL with `pgvector` supports Hierarchical Navigable Small World (HNSW) graph indexes for high-dimensional vector columns up to 2,000 dimensions. Unlike exact sequential scans, HNSW performs approximate nearest-neighbor search using cosine distance (`<=>`), trading a tiny fraction of recall for sub-10ms retrieval at scale.

