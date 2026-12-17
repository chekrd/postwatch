import { anthropicNews, anthropicResearch } from './anthropic.ts';
import { claudeArticles } from './claude-articles.ts';
import { claudeDev } from './claude-dev.ts';
import type { Source } from './types.ts';

export const SOURCES: Source[] = [anthropicNews, anthropicResearch, claudeArticles, claudeDev];
