# rOOm: the site

The pages and the API of rOOm (Nuxt 4). How to start everything is in the [`README.md`](../README.md) at the root of the repository.

| Folder | What it holds |
|--------|---------------|
| `app/pages`, `app/components`, `app/composables` | The pages, in Vue |
| `app/components/ds` | The design system, shown at `/design-system` |
| `app/lib/arduino` | The workshop: circuit, simulator (`sim/`), blocks (`blocks/`), courses (`course/`), lives (`live/`) |
| `server/api` | The API: one file per route, which checks who is calling |
| `server/utils` | The rules of the school, and the access to the database |
| `shared` | Types and rules used by the pages and the server |
| `i18n`, `content` | Texts in English and French, legal pages |
| `tests` | `arduino`, `school`, `live` (`yarn test`) and `access` (`yarn test:access`) |

```bash
yarn install
yarn dev            # http://localhost:5555, needs PocketBase on :8090
yarn build
yarn test
yarn test:access    # on a throwaway copy of the site
yarn lint
```

Settings: copy `.env.example` to `.env`.
