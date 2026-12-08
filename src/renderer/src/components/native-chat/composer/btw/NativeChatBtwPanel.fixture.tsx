import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { NativeChatBtwPanel } from './NativeChatBtwPanel'

const answered = {
  id: '1',
  question: 'Why does the collapsing trigger twice?',
  answer:
    'The listener is attached on every render, so **two** handlers run.\n\nAttach it in an effect with an empty dependency list.',
  refused: null
}
const pending = { id: '2', question: 'And the queue position?', answer: null, refused: null }

export const asking = defineFixture({
  width: 520,
  render: () => (
    <div className="native-chat-appearance relative h-48 p-4">
      <div className="absolute inset-x-4 bottom-4 h-10 rounded-md border" />
      <div className="absolute inset-x-4 bottom-4 h-0">
        <NativeChatBtwPanel entries={[answered, pending]} onDismiss={() => {}} />
      </div>
    </div>
  )
})

export const refused = defineFixture({
  width: 520,
  render: () => (
    <div className="native-chat-appearance relative h-48 p-4">
      <div className="absolute inset-x-4 bottom-4 h-10 rounded-md border" />
      <div className="absolute inset-x-4 bottom-4 h-0">
        <NativeChatBtwPanel
          entries={[
            {
              id: '3',
              question: 'What next?',
              answer: null,
              refused: 'A side question is already being answered.'
            }
          ]}
          onDismiss={() => {}}
        />
      </div>
    </div>
  )
})
