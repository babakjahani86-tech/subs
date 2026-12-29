import React from 'react';
import { Composition, type CalculateMetadataFunction } from 'remotion';
import {
  PersianCaptionComposition,
  type PersianCaptionCompositionProps,
} from './PersianCaptionComposition';

const DEFAULT_PROPS: PersianCaptionCompositionProps = {
  videoSrc: '',
  captions: [
    { text: 'روی', startMs: 220, endMs: 520, timestampMs: 370, confidence: 0.98 },
    { text: ' لپ\u200Cتاپ', startMs: 540, endMs: 960, timestampMs: 750, confidence: 0.96 },
    { text: ' G614JU', startMs: 990, endMs: 1650, timestampMs: 1320, confidence: 0.97, highlight: true },
    { text: ' زیرنویس', startMs: 1700, endMs: 2250, timestampMs: 1975, confidence: 0.99 },
    { text: ' کینتیک', startMs: 2280, endMs: 2850, timestampMs: 2565, confidence: 0.98, highlight: true },
    { text: ' لوکال', startMs: 2880, endMs: 3450, timestampMs: 3165, confidence: 0.99 },
  ],
  preset: 'kinetic-box',
  fontFamily: 'Vazirmatn',
  fontSize: 64,
  verticalPosition: 74,
  textColor: '#F8FAFC',
  activeColor: '#F59E0B',
  emphasisColor: '#FB7185',
  boxColor: '#F59E0B',
  activeScale: 1.14,
  combineWithinMs: 950,
};

const calculateDynamicMetadata: CalculateMetadataFunction<PersianCaptionCompositionProps> = ({
  props,
}) => {
  const fps = Math.max(24, Math.min(60, Number(props.fps) || 30));
  if (props.durationInFrames && props.durationInFrames > 0) {
    return {
      fps,
      durationInFrames: Math.round(props.durationInFrames),
    };
  }
  const maxEndMs = (props.captions || []).reduce(
    (max, item) => Math.max(max, Number(item.endMs) || 0),
    3000
  );
  return {
    fps,
    durationInFrames: Math.max(fps * 2, Math.ceil(((maxEndMs + 500) / 1000) * fps)),
  };
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="PersianReel"
        component={PersianCaptionComposition}
        durationInFrames={30 * 15}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={DEFAULT_PROPS}
        calculateMetadata={calculateDynamicMetadata}
      />
      <Composition
        id="PersianSquare"
        component={PersianCaptionComposition}
        durationInFrames={30 * 15}
        fps={30}
        width={1080}
        height={1080}
        defaultProps={DEFAULT_PROPS}
        calculateMetadata={calculateDynamicMetadata}
      />
      <Composition
        id="PersianWide"
        component={PersianCaptionComposition}
        durationInFrames={30 * 15}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={DEFAULT_PROPS}
        calculateMetadata={calculateDynamicMetadata}
      />
    </>
  );
};
