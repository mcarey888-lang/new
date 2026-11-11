# RevenueCat acknowledgement correction and bounded OpenAI validation

Original clean baseline: `5d078bdffd60d4de1c7a9eda6eda141abc15e86e`.
This is the metadata-only successor to reviewed preparation `2cdec0f5`.
The private delta manifest records exact result/tested commit and source hashes.
No original history or owner work is replaced.

## Confirmed contract and narrow correction

RevenueCat's official webhook documentation, retrieved 2026-11-11:
https://www.revenuecat.com/docs/integrations/webhooks

> Your server should return a 200 status code. Any other status code will be considered a failure by our backend.

It documents up to five retries with exponential backoff. Our previous receipt
handler's HTTP 202 was therefore incorrect, even though processing was successful.

Only the RevenueCat webhook acknowledgement changes; authenticated app intake
still legitimately uses 202, and no conversion send/consent/retention/payment
eligibility source logic changes.

| Actual route outcome | HTTP response |
| --- | --- |
| Eligible receipt durably processed/queued | 200 |
| Permanently ignored receipt (sandbox, wrong app, renewal etc.) | 200 |
| Already processed duplicate | 200 |
| Cancellation/refund suppressed unsent conversion | 200 |
| Missing/invalid webhook authorization | 401, before data work |
| Malformed receipt | 400, before data work |
| Processing/storage failure | 503, retryable; no raw details |
| Feature disabled before processing | 404, before data work |
| Feature disabled between route and receipt gates | 503; not falsely acknowledged |

The service's existing transaction commit completes before the route responds.
Synthetic Express tests exercise real loopback HTTP responses and the real
exported route/service with disposable in-memory boundaries, no database/provider
calls. They cover all four owner-verified products in the public setup JSON,
duplicate milestone/claim prevention, failure-then-retry, auth denial, invalid
payloads, suppressed refunds and both disable paths. Fixture amounts are synthetic,
not store-price verification. Existing unit refund expectation is updated to 200.
The first 120 runtime checks passed; TypeScript then caught one missing type
annotation in the new test fixture. That annotation was corrected without any
runtime behavior change. The package retains the failed and final check receipts.

## ONE real synthetic validation-only connection check

Unchanged `validateMeasurementProvider` from the baseline was bundled locally
and called once using the existing secret in process memory only.
The initial local bundler import attempt failed before executing any network
code; resolving esbuild from its existing API package fixed that tooling issue.
No installation, key export, provider retry or second network attempt occurred.

- Request started: **2026-11-11T19:11:45.255Z**
- Request completed: **2026-11-11T19:11:46.068Z**
- Endpoint: documented `https://bzr.openai.com/v1/events`
- Verified public Pixel ID: recorded in `OPENAI-ADS-PUBLIC-SETUP.json`
- Attempts: **one**
- Mode: **validate_only:true**, fixed synthetic app_installed/mobile_app event
- No customer identifiers, click reference, GPS, fitness or coaching data
- Redirects refused; bounded timeout; no logging of request headers/key
- Result: **HTTP 200**, content type **application/json**, `validated_only`
- Provider Date header: **Wed, 11 Nov 2026 19:11:46 GMT**
- Response body not read or saved; no provider event rows/Ads Manager records queried

OpenAI documents `validate_only:true` as validating without saving events:
https://developers.openai.com/ads/conversions-api

Thus this establishes credential/source endpoint acceptance of that validation
request under the documented no-save contract. It does not establish real
conversion delivery, attribution, RevenueCat webhook activation, production
backend/schema identity or physical device behavior. Both real-transmission
source locks remain false and byte-identical to the baseline.

The secret is never included in source, exports, command arguments, output or
receipt. The public setup JSON contains no credential and changes no provider
setting. Temporary validation opt-in/Pixel settings were supplied only to this
in-memory invocation; no persistent environment setting was changed.

## Shortest remaining activation path

1. **Original click provenance remains the principal external dependency.**
   Obtain OpenAI's supported direct-Play reference handoff and prove that exact
   original oppref reaches Android Install Referrer. An outer Play URL parameter
   is insufficient; no macro/destination/budget change is invented here. If the
   direct handoff is unsupported, separately approve a first-party handoff design.
2. After explicit authorization, configure the server's public source/app/product
   allowlists from the verified setup JSON and a separate RevenueCat webhook
   authorization secret. Keep credentials server-only. An existing CAPI key does
   not authenticate incoming RevenueCat requests.
3. Approve schema/backend rollout and durable retention scheduling. Deploy the
   exact reviewed backend with transmission still locked off; verify authenticated
   diagnostics/schema/privileges/source identity. No such rollout is done here.
4. Review privacy/provider-erasure/refund operations and the first-gross-payment
   metric. Authorize the separate source-lock activation and updated Android
   build, then RevenueCat webhook activation and controlled end-to-end acceptance.
   Currently disabled webhook returns 404 by design, so do not activate it yet.

No further CAPI credential entry is needed for the successful check. Remaining
owner-only approvals/access concern supported click handoff, secure incoming
webhook configuration and explicitly authorized operational/native activation.
No deployment, existing-database migration/write, provider/secret setting change,
campaign/budget/destination change, cloud/native build or real conversion was
performed by this correction.
