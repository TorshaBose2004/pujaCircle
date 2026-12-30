
import { z } from 'zod';

/**
 * Validation schema for GET /priests/understand
 *
 * Expected request:
 * GET /priests/understand?q=Durga%20Puja
 */
export const understandPriestQuerySchema = z.object({
    q: z
        .string({
            required_error: 'Search query is required.',
            invalid_type_error: 'Search query must be text.',
        })
        .trim()
        .min(2, 'Please enter at least 2 characters.')
        .max(300, 'Search query cannot exceed 300 characters.'),
});

// Type inferred from the Zod schema
export type UnderstandPriestQuery = z.infer<
    typeof understandPriestQuerySchema
>;
