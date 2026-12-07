import { CategoriesService } from '../../src/services/categories/categories.service';
import { assert, YELLOW, RESET } from './utils';

export async function run() {
  console.log(`${YELLOW}Testing CategoriesService...${RESET}`);
  const mockCategoriesRepo = {
    getAll: async (userId: string) => [
      { id: 'cat-1', name: 'Food', user_id: userId },
    ],
    create: async (body: any, userId: string) => ({
      id: 'cat-2',
      ...body,
      user_id: userId,
    }),
    update: async (id: string, body: any, userId: string) => ({
      id,
      ...body,
      user_id: userId,
    }),
    delete: async (id: string, userId: string) => ({ success: true }),
  };
  const categoriesService = new CategoriesService(mockCategoriesRepo as any);

  const cats = await categoriesService.getAll('user-1');
  assert(
    cats.length === 1 && cats[0].id === 'cat-1',
    'CategoriesService.getAll resolves and returns matching rows',
  );

  const newCat = await categoriesService.create({ name: 'Travel' }, 'user-1');
  assert(
    newCat.id === 'cat-2' && newCat.name === 'Travel',
    'CategoriesService.create resolves and returns created row',
  );

  const updatedCat = await categoriesService.update(
    'cat-1',
    { name: 'Groceries' },
    'user-1',
  );
  assert(
    updatedCat.id === 'cat-1' && updatedCat.name === 'Groceries',
    'CategoriesService.update resolves and returns updated row',
  );

  const deletedCat = await categoriesService.delete('cat-1', 'user-1');
  assert(
    (deletedCat as any).success === true,
    'CategoriesService.delete resolves and returns success status',
  );
}

if (require.main === module) {
  run().catch(console.error);
}
