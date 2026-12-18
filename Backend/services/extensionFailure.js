import { PlannerError } from './planner.js';

const plannerMessages = {
  timeout: 'took too long to choose a connector action.',
  rate_limit: 'is rate limited. Wait a moment before trying again.',
  model_access: 'could not authorize the planning request. Check the model provider account and API key.',
  model_request: 'rejected the connector tool definitions. Try selecting just the app you need.',
  invalid_call: 'returned an invalid connector action. Try specifying the app and the exact task.',
  planner_context: 'has too little context left for this task. Shorten the request or start a new chat.',
  model_unavailable: 'is unavailable for connector tasks right now.',
};

const messages = {
  'Approval vault unavailable': 'The server needs CONNECTOR_ENCRYPTION_KEY to save approvals.',
  'Credential unreadable': 'The server could not unlock this connection. Check the connector encryption key in the backend settings.',
  'Continuation is too large': 'The approval request is too large. Try a smaller attachment or a shorter chat.',
  'Approval storage unavailable': 'MakeChat could not save the approval request. Try again when chat storage is available.',
  'Source not found': 'The selected app is no longer connected. Check Apps and select the connection again.',
  'Tool changed': 'The app or its permissions changed. Review the selected app before continuing.',
  'Chat unavailable': 'This chat is unavailable. Refresh it or start a new chat.',
  'Unknown tool': 'The model selected an unavailable action. Specify the app and task in your request.',
  'Invalid arguments': 'The model supplied invalid connector inputs. Include the required details in your request.',
  'Arguments do not match tool': 'The model did not supply the inputs required by this action. Include the required details in your request.',
  'Arguments too large to review': 'The proposed connector action is too large to review. Split it into smaller tasks.',
};

// Only return fixed text and codes. Provider responses, prompts and secrets stay out of errors.
export function extensionFailure(error, model, previousActions = false) {
  const planner = error instanceof PlannerError;
  const code = planner ? error.code : 'extension';
  const name = model === 'nemotron-super' ? 'Nemotron 550B Ultra' : 'The selected model';
  const retry = planner && !previousActions && ['timeout', 'rate_limit', 'model_unavailable'].includes(code);
  let content = planner ? name + ' ' + plannerMessages[code]
    : Object.hasOwn(messages, error.message) ? messages[error.message]
    : error.name === 'ZodError' ? 'Check the apps and skills selected for this chat.'
    : 'MakeChat could not prepare your connector task. Refresh Apps and check the chat settings.';
  if (previousActions) content += ' Check Activity before repeating any action.';
  else if (retry) content += ' No connector action ran. Retry when ready.';
  return { content, connectorError: code, retryConnector: retry };
}
