export function parsePageParams(query = {}, defaultLimit = 20) {
  const hasPaging = query?.page !== undefined || query?.limit !== undefined;
  const page = Math.max(1, Number(query?.page || 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(query?.limit || defaultLimit) || defaultLimit));
  const skip = (page - 1) * limit;
  return { hasPaging, page, limit, skip };
}

export function buildPaginationMeta(page, limit, total, count) {
  return {
    page,
    limit,
    total,
    hasMore: (page - 1) * limit + count < total,
  };
}

