import type { CSSProperties } from 'react';

export default function ResourcePreview({ uri }: { uri: string }) {
  return (
    <iframe
      title="Resource preview"
      src={uri}
      style={previewStyle}
    />
  );
}

const previewStyle: CSSProperties = {
  flex: 1,
  width: '100%',
  height: '100%',
  border: 0,
  backgroundColor: '#FFFFFF',
};
