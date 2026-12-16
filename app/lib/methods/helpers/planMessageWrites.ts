export default function planMessageWrites<Incoming extends { _id: string }, Stored extends { id: string }>(
	incoming: Incoming[],
	stored: Stored[],
	shouldUpdate?: (record: Stored, message: Incoming) => boolean
) {
	const create: Incoming[] = [];
	const update: { record: Stored; message: Incoming }[] = [];
	if (!stored.length || !incoming.length) {
		return { create: incoming, update };
	}

	const storedById = new Map(stored.map(record => [record.id, record]));
	const matches = new Map<string, { firstMessage: Incoming; shouldUpdate: boolean }>();
	for (const message of incoming) {
		const record = storedById.get(message._id);
		if (!record) {
			create.push(message);
			continue;
		}
		let match = matches.get(message._id);
		if (!match) {
			match = { firstMessage: message, shouldUpdate: false };
			matches.set(message._id, match);
		}
		if (!match.shouldUpdate && (!shouldUpdate || shouldUpdate(record, message))) {
			match.shouldUpdate = true;
		}
	}
	for (const record of stored) {
		const match = matches.get(record.id);
		if (match?.shouldUpdate) {
			update.push({ record, message: match.firstMessage });
		}
	}
	return { create, update };
}
