import type { NativeChatLiveLine } from '../../../../../../shared/native-chat/transcript/row-content/native-chat-live-line'
import { useNativeChatStartingActivity } from '../../session/status/use-native-chat-starting-activity'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { nativeChatAppearanceStyle } from '../../appearance/native-chat-appearance-style'
import { NativeChatTurnActivityLine } from './NativeChatTurnActivityLine'

const STARTING_SERVERS = ['github', 'linear', 'postgres']
function QueueActivity({ text, stopping = false }: { text: string; stopping?: boolean }) {
  return (
    <div
      className="native-chat-appearance bg-chat-canvas p-4"
      style={nativeChatAppearanceStyle({})}
    >
      <NativeChatTurnActivityLine
        line={{ thinking: true, stopping, activityText: text, reasoning: null, waitingFor: null }}
      />
    </div>
  )
}

export const queued = defineFixture({
  width: 720,
  render: () => <QueueActivity text="Queued (position 12)" />
})
export const narrow = defineFixture({
  width: 360,
  render: () => <QueueActivity text="Queued (position 12)" />
})
export const largePosition = defineFixture({
  width: 360,
  render: () => <QueueActivity text="Queued (position 9007199254740991)" />
})
export const unknownPosition = defineFixture({
  width: 360,
  render: () => <QueueActivity text="Queued" />
})
export const stopping = defineFixture({
  width: 360,
  render: () => <QueueActivity text="Queued (position 12)" stopping />
})

const awaited: NativeChatLiveLine = {
  thinking: false,
  stopping: false,
  activityText: null,
  waitingFor: 'Claude',
  reasoning: null
}

export const sending = defineFixture({
  width: 360,
  render: () => <NativeChatTurnActivityLine line={{ ...awaited, delivering: true }} />
})

export const waiting = defineFixture({
  width: 360,
  render: () => <NativeChatTurnActivityLine line={awaited} />
})

function StartingWithMcpServersLine(): React.JSX.Element {
  const activity = useNativeChatStartingActivity(STARTING_SERVERS, 'OpenCode')
  return (
    <NativeChatTurnActivityLine
      line={{ ...awaited, delivering: true, activityText: activity?.text ?? null }}
    />
  )
}

export const startingWithMcpServers = defineFixture({
  width: 560,
  render: () => <StartingWithMcpServersLine />
})
