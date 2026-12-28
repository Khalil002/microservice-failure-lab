# Microservice Failure Lab

Break a microservice from the browser and watch the rest of the system keep working.

A React dashboard shows a live map of a gateway, five services and a database, with real requests running through them. Break any service: its requests fail, circuit breakers cut it off, and the others keep answering.

A second website, the registry, is where anyone can create, find, modify and delete people. It runs on the same services, so breaking one breaks the site too. The lab follows each visitor's request through the gateway, the service and the database.

## Run it

You need Docker.

```bash
docker compose up --build
```

Open the lab at http://localhost:8088 and the registry site at http://localhost:8089. The API is at http://localhost:8000. All three are only reachable from your own machine.

## Architecture

```mermaid
flowchart LR
  Visitor --> Registry[Registry site] --> Gateway
  You --> Lab[Lab dashboard] --> Gateway
  Gateway --> create-ms & read-ms & update-ms & delete-ms & log-ms
  create-ms & read-ms & update-ms & delete-ms & log-ms --> MongoDB
```

The two sites are separate React apps, each in its own nginx container. The registry only passes on `/people` and `/logs` requests, so the break controls cannot be reached from its address.

| Request | Service |
| --- | --- |
| `POST /people` | create-ms |
| `GET /people`, `GET /people/:idNumber` | read-ms |
| `PATCH /people/:idNumber` | update-ms |
| `DELETE /people/:idNumber` | delete-ms |
| `GET /logs` | log-ms |
| `GET /lab/requests/stream` | the gateway, as a live stream of visitors' requests |
| `GET /lab/status` | the gateway, which checks every service |
| `PUT /lab/services/:name/fault` | the named service, with `{"mode": "none" \| "slow" \| "down" \| "db"}` |

## How failures work

Each service can be broken on its own, or several at once.

| Mode | What the service does | Response at first | After 3 failures |
| --- | --- | --- | --- |
| Slow | Holds each request for 5 seconds | 504 after 2 seconds | 503 at once, from the gateway's breaker |
| Down | Drops every connection | 503 | 503 at once, from the gateway's breaker |
| DB stuck | Answers, but its database calls hang | 503 after 0.8 seconds | 503 at once, from its own breaker |

These failures are simulated inside the service, so the dashboard never needs control of Docker. Stopping the real container gives the same result:

```bash
docker compose stop create-ms
```

Freeze the database to see the limit of this design. Every service shares it, so all five open their database breakers together:

```bash
docker compose pause mongo
```

`docker compose unpause mongo` brings it back.

## Circuit breakers

There are two layers, both using the small [`CircuitBreaker`](packages/breaker/src/index.js) class:

- **Gateway:** one breaker per service, so a broken service cannot slow down calls to the others.
- **Service:** one breaker around that service's database calls.

A breaker opens after 3 failures in a row and rejects calls for 5 seconds. It then lets one trial call through, which either closes it or opens it for another 5 seconds.

Two choices keep the layers from interfering:

- **Only a missing answer counts against a service.** If a service replies 503 because its database is stuck, the gateway breaker stays closed, because the service itself is alive.
- **The inner timeout is shorter.** A service gives up on a database call after 0.8 seconds, so even two calls finish inside the gateway's 2 seconds. A stuck database is therefore never mistaken for a dead service.

Invalid input and duplicate IDs never count as failures.

## Following a visitor's request

1. The registry site sends an `x-lab-source: website` header, and the gateway gives the request an ID.
2. The service records each database step and returns the list to the gateway in a header.
3. The gateway streams the request to the lab with server-sent events, once when it starts and once when it finishes.

The gateway stores route patterns such as `/people/:idNumber`, never the ID number or the form data. It keeps the latest 30 requests in memory.

The lab's automatic traffic only uses people marked `sample`, so it never changes or deletes someone a visitor created.

## Known limits

- **Audit entries can be lost.** A service saves the person, then the audit entry. If the second write fails, the entry is gone. An outbox and a queue would fix this.
- **A timed-out write may still happen.** The service stops waiting after 0.8 seconds, but MongoDB may finish the write later. Repeating a create is safe, because ID numbers are unique.
- **Breaker state is per process.** Running several gateways would mean each one learns about a failure separately.
- **Traces stop where answers stop.** If a service never answers, the lab cannot show what it did with the database. OpenTelemetry would fix this.
- **The registry site has no accounts.** Anyone who knows a document number can read, change or delete that person, as in the original app.
- **Faults are shared.** Everyone using the same instance sees the same failure, and there is no authentication, so don't host it publicly as it is.

## Next

1. A queue and outbox for the audit log, and a separate read model for read-ms
2. Request tracing with OpenTelemetry, integration tests and CI
3. A public demo with failures isolated per visitor

## Development

Needs Node 24 or later.

```bash
npm install
npm test
```

To work on a site with live reload, keep the containers running and start one of these:

```bash
npm run dev -w lab
```

```bash
npm run dev -w registry
```

The sites link to each other. To host them somewhere else, set `LAB_URL` and `REGISTRY_URL` before building.

This project grew out of [DB-Admin-WebApp](https://github.com/Khalil002/DB-Admin-WebApp), a CRUD app with the same service layout. The registry site is that app's frontend, rebuilt in React.
