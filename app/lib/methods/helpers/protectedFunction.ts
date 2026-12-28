export default <Args extends unknown[]>(fn: (...params: Args) => void) =>
	(...params: Args) => {
		try {
			fn(...params);
		} catch (e) {
			console.log(e);
		}
	};
