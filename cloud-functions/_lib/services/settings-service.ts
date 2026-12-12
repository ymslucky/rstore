import type { AppSettings } from '../../../lib/contracts';
import { validateSettings } from '../domain/settings';
import type { SettingsRepository } from '../repositories/settings-repository';

export type SettingsService = ReturnType<typeof createSettingsService>;

/** 设置用例：读取即当前生效值，写入前严格校验 */
export function createSettingsService(repository: SettingsRepository) {
  return {
    get(): Promise<AppSettings> {
      return repository.read();
    },

    async update(input: unknown): Promise<AppSettings> {
      const settings = validateSettings(input);
      await repository.write(settings);
      return settings;
    },
  };
}
