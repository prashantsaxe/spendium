/** Category → hex palette now lives with the categories themselves (single
 * source, `lib/categories.ts`). This path stays as a re-export so existing
 * imports/tests keep working. */
export { CATEGORY_COLORS } from './categories';
