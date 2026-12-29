/** The few chrome.* APIs unit tests need, behaving like the real ones. */
import { vi } from "vitest";

type Items = Record<string, unknown>;

class FakeStorageArea {
  private items: Items = {};

  /** Chrome stores JSON and returns object keys sorted, not as inserted. */
  private static copy(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(FakeStorageArea.copy);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value)
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([key, child]) => [key, FakeStorageArea.copy(child)]),
      );
    }
    return value;
  }

  get = vi.fn(async (key: string) =>
    key in this.items ? { [key]: FakeStorageArea.copy(this.items[key]) } : {},
  );
  set = vi.fn(async (values: Items) => {
    Object.assign(this.items, FakeStorageArea.copy(values));
  });
  remove = vi.fn(async (keys: string | string[]) => {
    for (const key of [keys].flat()) delete this.items[key];
  });
  setAccessLevel = vi.fn(async () => undefined);
  dump = () => JSON.stringify(this.items);
}

export function installFakeChrome() {
  const session = new FakeStorageArea();
  const local = new FakeStorageArea();
  const alarms = new Map<string, chrome.alarms.AlarmCreateInfo>();
  const saving = {
    value: true,
    levelOfControl: "controllable_by_this_extension",
  };
  let granted = false;

  const fake = {
    storage: { session, local },
    alarms: {
      create: vi.fn(
        async (name: string, info: chrome.alarms.AlarmCreateInfo) =>
          void alarms.set(name, info),
      ),
      clear: vi.fn(async (name: string) => alarms.delete(name)),
    },
    permissions: {
      contains: vi.fn(async () => granted),
      request: vi.fn(async () => (granted = true)),
      remove: vi.fn(async () => {
        granted = false;
        return true;
      }),
    },
    get privacy() {
      if (!granted) return undefined;
      return {
        services: {
          passwordSavingEnabled: {
            get: async () => ({ ...saving }),
            set: async ({ value }: { value: boolean }) => {
              saving.value = value;
              saving.levelOfControl = "controlled_by_this_extension";
            },
            clear: async () => {
              saving.value = true;
              saving.levelOfControl = "controllable_by_this_extension";
            },
          },
        },
      };
    },
  };
  vi.stubGlobal("chrome", fake);
  return { session, local, alarms, saving, permissions: fake.permissions };
}
