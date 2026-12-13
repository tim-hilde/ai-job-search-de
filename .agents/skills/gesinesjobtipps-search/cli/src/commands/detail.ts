import { writeError } from "../helpers.js"

export function runDetail(): number {
  writeError(
    "Gesines Jobtipps has no detail page: a posting lives on the employer's site or as a PDF under gesinesjobtipps.de/wp-content/. Fetch the `url` from the search result with WebFetch instead.",
    "DETAIL_UNSUPPORTED",
  )
  return 1
}