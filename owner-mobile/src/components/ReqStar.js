import { Text } from 'react-native';

export function ReqStar() {
  return <Text style={{ color: '#DC2626', fontWeight: '800' }}> *</Text>;
}

export function renderLabelWithStar(label) {
  if (typeof label !== 'string') return label;
  if (label.endsWith(' *')) {
    return (
      <>
        {label.slice(0, -2)}
        <ReqStar />
      </>
    );
  }
  return label;
}

