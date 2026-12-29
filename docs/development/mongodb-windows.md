# MongoDB development setup on Windows

## Repository configuration

The project README identifies MongoDB Atlas as the intended database service. Docker MongoDB is not configured in this repository. The backend loads `.env` from its current working directory via `dotenv`; run backend npm scripts from the `backend` package so `backend/.env` is loaded. Environment variables already present in the process take precedence over `.env`.

`backend/.env` is ignored by Git. Keep credentials and local secrets there, and do not commit them. The backend currently defaults to a localhost development database only when `MONGODB_URI` is not set. Tests use `MONGODB_TEST_URI` when provided; otherwise the test runner selects a separate `unideliver_test_<pid>` database.

Run the non-mutating connection and topology check from `backend`:

```powershell
npm run db:check
```

It issues MongoDB `ping` and `hello` commands, reports whether the deployment is a replica set, `mongos`, or standalone, and never prints the connection URI. Assignment and reassignment require transaction support; standalone deployments return an explicit service-unavailable error rather than proceeding without an audit record.

## Recommended: MongoDB Atlas

Use the Atlas URI in the ignored `backend/.env` when an authorized cluster and database user are available. Ensure the development machine is allowed by the cluster network access configuration. Atlas replica-set deployments support the transactions used by assignment/audit writes. Do not copy production credentials into development config.

## Local Community Server alternative

No MongoDB Community Server, `mongosh`, or Windows MongoDB service is included with this repository. Docker Desktop is another option only after its engine is running; this repository does not provide a MongoDB Compose configuration.

To run locally:

1. Install MongoDB Community Server using the official [Windows installation guide](https://www.mongodb.com/docs/manual/administration/install-community-windows/). Configure it as a Windows service.
2. Install [MongoDB Shell (`mongosh`)](https://www.mongodb.com/docs/mongodb-shell/install/) separately; current MongoDB Server installers do not include it.
3. Configure the service's `mongod.cfg` with a single-node replica set (for example, `replication.replSetName: rs0`), then restart the `MongoDB` service. Follow MongoDB's [replica-set configuration guidance](https://www.mongodb.com/docs/manual/tutorial/convert-standalone-to-replica-set/).
4. Initialize the replica set once from `mongosh` with `rs.initiate()` and verify it becomes primary with `rs.status()`.
5. Keep the local development database separate from tests. Use `MONGODB_TEST_URI` only for a disposable database whose name begins `unideliver_test_`; the integration-test teardown drops that database.
6. Run `npm run db:check` from `backend`. Do not treat a successful TCP connection alone as proof that transactions are supported.

If you do not need a local server, use the Atlas deployment described by the project instead of installing MongoDB or configuring Docker.
