import { writeError } from "../helpers.js"

export interface DetailOpts {
  id: string
}

export function runDetail(_opts: DetailOpts): number {
  writeError(
    "kultweet has no detail page: a posting lives on the employer's site or as a PDF under kultweet.de/jobs/. Fetch the `url` from the search result with WebFetch instead.",
    "DETAIL_UNSUPPORTED",
  )
  return 1
}
