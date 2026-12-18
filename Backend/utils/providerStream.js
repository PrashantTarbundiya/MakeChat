import { Readable } from 'node:stream';
import { createInterface } from 'node:readline';
import { once } from 'node:events';

// OpenAI-compatible providers may split a UTF-8 character or JSON line across reads.
export async function relayCompletion(body, res, signal, emit = chunk => res.write(chunk)) {
  const source = Readable.fromWeb(body, { signal });
  const lines = createInterface({ input: source, crlfDelay: Infinity });
  let fullResponse = '';
  try {
    for await (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') break;
      if (!data) continue;
      const event = JSON.parse(data);
      if (event.error) throw new Error('Provider stream failed');
      const content = event.choices?.[0]?.delta?.content;
      if (!content) continue;
      fullResponse += content;
      if (!emit(`data: ${JSON.stringify({ content })}\n\n`)) {
        await once(res, 'drain', { signal });
      }
    }
    return fullResponse;
  } finally {
    lines.close();
    source.destroy();
  }
}
