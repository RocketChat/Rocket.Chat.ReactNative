import { renderHook } from '@testing-library/react-native';

import { type ICannedResponse } from '~/definitions/ICannedResponse';
import { type ILivechatDepartment } from '~/definitions/ILivechatDepartment';
import { useCannedResponsesWithScopeNames } from '../useCannedResponsesWithScopeNames';

const response = (fields: Partial<ICannedResponse>) => ({ scope: 'global', ...fields }) as ICannedResponse;
const department = (_id: string, name: string) => ({ _id, name }) as ILivechatDepartment;

it('uses the first matching name and keeps distinct fallbacks for department and scope labels', () => {
	const departments = [
		department('global', 'Public'),
		department('support', 'Support'),
		department('support', 'Second'),
		department('empty', ''),
		department('empty', 'Second')
	];
	const cannedResponses = [
		response({}),
		response({ departmentId: 'support' }),
		response({ departmentId: 'missing' }),
		response({ departmentId: 'empty' }),
		response({ scope: 'empty' }),
		response({ scope: 'unknown' })
	];
	const { result } = renderHook(() => useCannedResponsesWithScopeNames(cannedResponses, departments));
	expect(result.current.map(({ scopeName }) => scopeName)).toEqual(['Public', 'Support', 'Department', 'Department', '', '']);
});

it('refreshes labels when departments arrive or a page is added and reuses them on other renders', () => {
	const responses = [response({ departmentId: 'support' })];
	const departments = [department('support', 'Support'), department('global', 'Public')];
	const { result, rerender } = renderHook(
		({ cannedResponses, loadedDepartments }: { cannedResponses: ICannedResponse[]; loadedDepartments: ILivechatDepartment[] }) =>
			useCannedResponsesWithScopeNames(cannedResponses, loadedDepartments),
		{ initialProps: { cannedResponses: responses, loadedDepartments: [] as ILivechatDepartment[] } }
	);
	expect(result.current).toEqual([]);

	rerender({ cannedResponses: responses, loadedDepartments: departments });
	expect(result.current.map(({ scopeName }) => scopeName)).toEqual(['Support']);

	const pagedResponses = [...responses, response({})];
	rerender({ cannedResponses: pagedResponses, loadedDepartments: departments });
	const labeledResponses = result.current;
	expect(labeledResponses.map(({ scopeName }) => scopeName)).toEqual(['Support', 'Public']);

	rerender({ cannedResponses: pagedResponses, loadedDepartments: departments });
	expect(result.current).toBe(labeledResponses);
});
