import { FlickerSpinner } from 'flicker-dot';

const f = false;
const t = true;

const makechatLoaderGrids = [
  // Frame 1: Empty bubble
  [
    f, f, f, f, f, f, f,
    f, t, t, t, t, t, f,
    f, t, f, f, f, t, f,
    f, t, f, f, f, t, f,
    f, t, t, t, t, t, f,
    f, f, t, f, f, f, f,
    f, f, f, f, f, f, f
  ],
  // Frame 2: 1 dot
  [
    f, f, f, f, f, f, f,
    f, t, t, t, t, t, f,
    f, t, f, f, f, t, f,
    f, t, t, f, f, t, f,
    f, t, t, t, t, t, f,
    f, f, t, f, f, f, f,
    f, f, f, f, f, f, f
  ],
  // Frame 3: 2 dots
  [
    f, f, f, f, f, f, f,
    f, t, t, t, t, t, f,
    f, t, f, f, f, t, f,
    f, t, t, f, t, t, f,
    f, t, t, t, t, t, f,
    f, f, t, f, f, f, f,
    f, f, f, f, f, f, f
  ],
  // Frame 4: 3 dots
  [
    f, f, f, f, f, f, f,
    f, t, t, t, t, t, f,
    f, t, f, f, f, t, f,
    f, t, t, t, t, t, f,
    f, t, t, t, t, t, f,
    f, f, t, f, f, f, f,
    f, f, f, f, f, f, f
  ]
];

export const MakeChatLoader = ({ loadingText }) => {
  return (
    <div className="bg-white/5 rounded-2xl px-5 py-4 self-start flex items-center gap-4 shadow-lg border border-white/10 backdrop-blur-sm">
      <FlickerSpinner
        grids={makechatLoaderGrids}
        onColor="#3B82F6" // Tailwind blue-500
        offColor="#374151" // Tailwind gray-700
        size={24}
        speed={1.5}
      />
      <span className="text-white/80 font-medium tracking-wide text-sm">{loadingText}</span>
    </div>
  );
};
