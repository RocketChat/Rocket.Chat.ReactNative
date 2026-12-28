import { useMemo } from 'react';

import { type ICannedResponse } from '~/definitions/ICannedResponse';
import { type ILivechatDepartment } from '~/definitions/ILivechatDepartment';

export function useCannedResponsesWithScopeNames(cannedResponses: ICannedResponse[], departments: ILivechatDepartment[]) {
	const departmentNames = useMemo(() => {
		const names = new Map<string, string>();
		for (const { _id, name } of departments) {
			if (!names.has(_id)) {
				names.set(_id, name);
			}
		}
		return names;
	}, [departments]);

	return useMemo(
		() =>
			departmentNames.size
				? cannedResponses.map(cannedResponse => ({
						...cannedResponse,
						scopeName: cannedResponse.departmentId
							? departmentNames.get(cannedResponse.departmentId) || 'Department'
							: (departmentNames.get(cannedResponse.scope) ?? '')
					}))
				: [],
		[cannedResponses, departmentNames]
	);
}
