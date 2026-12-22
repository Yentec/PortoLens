import {
  type ErrorCode,
  PROBLEM_DETAILS_MEDIA_TYPE,
  type ProblemDetails,
} from '@portolens/contracts';

/** An error response as the API sends it (ADR 0019). */
export function problemResponse(
  status: number,
  code: ErrorCode,
  members: Partial<ProblemDetails> = {},
): Response {
  const problem: ProblemDetails = {
    type: 'about:blank',
    title: 'HTTP status phrase',
    status,
    code,
    params: {},
    requestId: '01a28e7a-fabf-772f-92bb-ad9e432302b9',
    ...members,
  };
  return Response.json(problem, {
    status,
    headers: { 'Content-Type': PROBLEM_DETAILS_MEDIA_TYPE },
  });
}
