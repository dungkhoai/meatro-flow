# API mocks

During capture the app calls mflow's mock server instead of the real API, so images do not change with stock, time or order status,
and no backend or test account is needed. The data is JSON files in the map, **written once while reading the code**,
committed with the code and reused by every capture run. Do not call the real API to get data, and do not rebuild mocks for each capture.

## Enabling

```yaml
app:
  mock:
    target: https://staging.example.com/api   # optional: the real API, used only by `mflow mock record`
    # arg: api          name of the launch argument that carries the mock address (default api)
    # port: 4010        mock server port (if busy, a free port is used)
    # base: base        base set, always used
    # passthrough: true an API without a mock goes to the real API instead of being reported (not recommended when capturing)
    # host: 10.0.2.2    address the app uses to reach the computer running mflow, when it cannot be worked out

subflows:
  orders_empty: { mock: true }        # the set .mflow/mocks/orders_empty/
  server_error: { mock: true }
```

```yaml
# .mflow/screens/orders.yaml
name: Orders
requires: [login]
ready: cell_order
states:
  empty:  { name: No orders yet, requires: [orders_empty], ready: txt_orders_empty }
  error:  { name: Load error,    requires: [server_error], ready: btn_retry }
```

The app gets its base URL through the SDK, which changes it only when mflow is running:

| Platform | Code |
|---|---|
| Android | `MeatroFlow.apiBase(intent, BuildConfig.API_URL)` at the top of the root Activity's `onCreate`; where Retrofit is created use `MeatroFlow.apiBase(BuildConfig.API_URL)`. The debug build must allow cleartext to `localhost` (android.md). |
| iOS | `MeatroFlow.apiBase("https://api.example.com/")`. The debug build enables `NSAllowsLocalNetworking` (ios.md). |
| Web | `apiBase('/api')` from `meatroflow.js`. The mock server already sends CORS headers. |

mflow does the rest: starts the server, runs `adb reverse` for the port on Android, passes the address
`http://<host>:<port>/_mflow/<base set + sets of the mock subflows>` as the launch argument `api` (web: URL query).
Each flow has its own address, so states running in parallel do not mix data.

## Mock files

`.mflow/mocks/<set>/<METHOD> <path>.json`, one file per API. The file name is only for finding it; matching uses `method` + `path`.

```json
{
  "method": "GET",
  "path": "/orders",
  "query": { "status": "active" },
  "status": 200,
  "delay": 600,
  "body": [
    { "id": "DH-1024", "total": 498000, "status": "SHIPPING", "created_at": "2026-11-20T09:15:00Z" }
  ]
}
```

- `path`: the path **relative to the client's base URL** (Retrofit `@GET("orders")` with baseUrl `.../api/` → `/orders`).
  Patterns: `/orders/:id`, `/files/*`. A fixed path wins over a pattern.
- `query`: optional, matches only when the request has all of these query values. Empty = any query (pagination returns the same page).
- `status`: default 200. Errors: `{ "status": 500, "body": { "message": "Server error" } }`.
- Body: `body` (JSON), `text` (string) or `base64` (image, file). `headers` adds headers.
- `delay` (ms): keeps the loading state longer when you need to capture it. Normally left out.
- A later set overrides an earlier one by `method + path`: the set `orders_empty` needs only **one** file `GET orders.json` with `"body": []`,
  every other API comes from the base set.
- Edits take effect immediately, nothing needs restarting.

## Writing mocks from the code (the main way)

Do it when you declare/edit a screen that calls an API, in the same change:

1. **Find the screen's API calls.** From the screen's `files` → ViewModel/presenter → repository/use case → client:
   - Android: Retrofit interface (`@GET("orders/{id}")`, `@Query`), Ktor `client.get("...")`, Apollo/GraphQL.
   - iOS: `URLRequest(url: base.appendingPathComponent("orders"))`, Alamofire `AF.request`, an `Endpoint` enum.
   - Web: `fetch(\`${base}/orders\`)`, axios instance, React Query `queryFn`, OpenAPI client.
   Note the method, path (turn `{id}` into `:id`), important filter queries, and every API the screen calls when it opens (secondary ones too:
   cart badge, user profile in the header).
2. **Read the response type.** DTO/model: field names as serialized (`@SerializedName("created_at")`, `@Json(name=)`,
   `@SerialName`, `CodingKeys`, `keyDecodingStrategy = .convertFromSnakeCase`, TS interface), types (number or string,
   ISO 8601 date or epoch, upper-case enums?), required fields (non-null in Kotlin, non-optional in Swift),
   wrappers (`{ data: [...], meta: {...} }`, pagination `{ items, next_cursor }`). If a required field is missing the app
   fails to parse and the screen shows an error: check this part carefully.
3. **Write the data.**
   - Realistic and in the app's own language (product names, people's names, addresses).
   - Fixed: concrete dates, no "today", no random numbers. Images: a fixed URL the app already uses (staging CDN),
     or `null`/empty if the UI has a placeholder. If slow network images make screenshots differ, leave them empty rather than using an unknown URL.
   - Enough to show the layout: 3–6 items in a list, one long name to show wrapping/truncation, every enum status
     that the UI colors differently.
   - Consistent across APIs (ids in the list match the detail `/orders/:id`, totals match the lines).
4. **Split into sets.** "Normal" data goes in `base/`. Each state that needs different data (empty, error, many pages,
   expired account, VIP) is its own set holding only the APIs that differ; declare a `mock: true` subflow with the same name and add it to
   the state's `requires`. Name sets after the data (`orders_empty`, `cart_out_of_stock`), not the screen.
5. **Sign-in.** Sign-in/refresh-token APIs are APIs too: mock `POST /auth/login` to return a fake token and `GET /me` to return a profile.
   The `login` subflow (UI taps or `seed`) then works without a real account.
6. **Check.** `mflow mock` lists the sets and APIs; `mflow validate` reports broken JSON, a missing `path`, a mock subflow without a set.
   Capture that screen once. APIs still missing a mock are reported in the screen's error (and at the end of capture)
   together with the file to add, e.g. `GET /me` → `.mflow/mocks/base/GET me.json`: write exactly that file.

When an API changes in the code (new field, new path, new type), edit the mock file in the same change, just as you edit
the screen's file when a button changes.

## Recording from the real API (when the code is not enough)

When the response cannot be worked out from the code (third-party API, dynamic JSON, `Map<String, Any>`) and the user agrees to use
the real/staging backend:

```bash
mflow open orders --record base          # opens the app at the orders screen; calls go through the real API and are saved to mocks/base/
mflow mock record base --target https://staging.example.com/api   # only runs the recording server; you use the app yourself
```

The recorded files are plain JSON: review them, remove personal data/tokens and shorten long lists before committing.

## Commands

```
mflow mock                         # the sets, the APIs in each and the subflows that use them
mflow mock serve [--port N]        # run the mock server to try it by hand (web dev server, debug app)
mflow mock record <set> [--target] # recording server
mflow open <screen> [--record <set>]   # open the app at a screen with mocks (the server runs until Ctrl+C)
```
