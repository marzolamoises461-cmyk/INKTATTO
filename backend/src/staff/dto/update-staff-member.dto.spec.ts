import { validate } from 'class-validator';
import { UpdateStaffMemberDto } from './update-staff-member.dto';

describe('UpdateStaffMemberDto', () => {
  it('keeps fields optional while validating provided values', async () => {
    const emptyResult = await validate(Object.assign(new UpdateStaffMemberDto(), {}));
    const validPartialResult = await validate(
      Object.assign(new UpdateStaffMemberDto(), { isActive: false }),
    );
    const invalidPartialResult = await validate(
      Object.assign(new UpdateStaffMemberDto(), { name: 'A' }),
    );

    expect(emptyResult).toHaveLength(0);
    expect(validPartialResult).toHaveLength(0);
    expect(invalidPartialResult.map(({ property }) => property)).toContain('name');
  });
});
