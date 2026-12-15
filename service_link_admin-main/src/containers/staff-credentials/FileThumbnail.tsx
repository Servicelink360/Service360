import { FileImageOutlined, FilePdfOutlined, FileTextOutlined } from '@ant-design/icons';
import { Image } from 'antd';
import React from 'react';
import { AttachmentKind, attachmentKindFromName } from './types';

type Props = {
  name?: string;
  url?: string;
  kind?: AttachmentKind;
  size?: 'sm' | 'lg';
};

const FileThumbnail: React.FC<Props> = ({ name, url, kind, size = 'sm' }) => {
  if (!name && !url) return <span>—</span>;
  const resolvedKind = kind || attachmentKindFromName(name, undefined);
  const cls = size === 'lg' ? 'scr-thumb scr-thumb--lg' : 'scr-thumb';
  const title = name || 'Attachment';

  // Images: inline preview. PDF/Word/other: open in new tab (antd Image is wrong for non-images).
  if (url && resolvedKind === 'image') {
    return (
      <span className={cls} title={title}>
        <Image
          src={url}
          alt={title}
          width={size === 'lg' ? 96 : 44}
          height={size === 'lg' ? 120 : 56}
          style={{ objectFit: 'cover', borderRadius: 6 }}
          preview={{ src: url }}
        />
      </span>
    );
  }

  if (url) {
    return (
      <a
        className={`${cls} scr-thumb--file`}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        title={`Open ${title}`}
        aria-label={`Open ${title}`}
      >
        {resolvedKind === 'pdf' ? (
          <FilePdfOutlined />
        ) : (
          <FileTextOutlined />
        )}
        <span className="scr-thumb-file-name">{name || 'Open file'}</span>
      </a>
    );
  }

  return (
    <span className={`${cls} scr-thumb--icon`} title={title}>
      {resolvedKind === 'pdf' ? (
        <FilePdfOutlined />
      ) : resolvedKind === 'image' ? (
        <FileImageOutlined />
      ) : (
        <FileTextOutlined />
      )}
    </span>
  );
};

export default FileThumbnail;
