export function partitionCatalogUpdates<Record extends { id: string }, Update extends { _id: string }>(
	records: Record[],
	updates: Update[]
) {
	const toUpdate: { record: Record; changes: Update }[] = [];
	if (!records.length || !updates.length) {
		return { toCreate: updates, toUpdate };
	}

	const firstUpdateById = new Map<string, Update>();
	for (const update of updates) {
		if (!firstUpdateById.has(update._id)) {
			firstUpdateById.set(update._id, update);
		}
	}

	const matchedIds = new Set<string>();
	for (const record of records) {
		const changes = firstUpdateById.get(record.id);
		if (changes) {
			toUpdate.push({ record, changes });
			matchedIds.add(record.id);
		}
	}

	return { toCreate: updates.filter(update => !matchedIds.has(update._id)), toUpdate };
}
