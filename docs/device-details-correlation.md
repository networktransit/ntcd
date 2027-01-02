# Device details request correlation

`getDeviceDetails` requests may include a top-level `requestId`: an opaque,
client-generated string of 1–128 ASCII letters, digits, underscores or hyphens
(`^[A-Za-z0-9_-]{1,128}$`). The server echoes a valid ID as the top-level
`requestId` of the corresponding response, independently of the CSV or JSON
export data. Use a distinct ID for each outstanding request and match the
response before consuming it.

When the field is absent or invalid (including the wrong type), it is omitted
from the response and the export proceeds normally. Legacy servers may also
omit it; clients should not attribute an uncorrelated response to a newer
request. The ID does not alter device selection or authorization.
