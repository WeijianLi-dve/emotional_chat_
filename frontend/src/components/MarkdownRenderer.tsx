import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import styled from 'styled-components';
import {
  linkCitationMarkers,
  safeCitationAnchorKey,
} from '../utils/citationLinks';

const MarkdownContainer = styled.div`
  line-height: 1.7;
  word-wrap: break-word;
  overflow-wrap: break-word;

  h1, h2, h3, h4, h5, h6 {
    margin: 0.8em 0 0.4em 0;
    font-weight: 600;
    line-height: 1.4;
  }

  h1 { font-size: 1.4em; }
  h2 { font-size: 1.25em; }
  h3 { font-size: 1.15em; }
  h4 { font-size: 1.05em; }

  p {
    margin: 0.4em 0;
  }

  ul, ol {
    margin: 0.4em 0;
    padding-left: 1.5em;
  }

  li {
    margin: 0.2em 0;
  }

  code {
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    padding: 0.12em 0.38em;
    border-radius: 5px;
    font-size: 0.9em;
    font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  }

  pre {
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    padding: 0.8em 1em;
    border-radius: 10px;
    overflow-x: auto;
    margin: 0.5em 0;

    code {
      background: none;
      padding: 0;
      font-size: 0.85em;
    }
  }

  blockquote {
    border-left: 3px solid var(--accent-primary);
    margin: 0.5em 0;
    padding: 0.3em 0.8em;
    color: var(--text-secondary);
    background: var(--accent-soft);
    border-radius: 0 6px 6px 0;
  }

  table {
    border-collapse: collapse;
    margin: 0.5em 0;
    width: 100%;
    font-size: 0.9em;
  }

  th, td {
    border: 1px solid var(--border-default);
    padding: 0.4em 0.8em;
    text-align: left;
  }

  th {
    background: var(--bg-subtle);
    font-weight: 600;
  }

  hr {
    border: none;
    border-top: 1px solid var(--border-default);
    margin: 0.8em 0;
  }

  strong {
    font-weight: 600;
  }

  a {
    color: var(--accent-primary);
    text-decoration: none;
    &:hover {
      text-decoration: underline;
    }
  }

  img {
    max-width: 100%;
    border-radius: 8px;
  }

  & > *:first-child {
    margin-top: 0;
  }

  & > *:last-child {
    margin-bottom: 0;
  }
`;

const CitationLink = styled.a`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 19px;
  height: 17px;
  padding: 0 4px;
  margin: 0 2px;
  color: var(--accent-primary);
  background: var(--accent-soft);
  border: 1px solid color-mix(in srgb, var(--accent-primary) 23%, transparent);
  border-radius: 5px;
  font-size: 0.72em;
  font-weight: 750;
  line-height: 1;
  text-decoration: none;
  vertical-align: super;

  &:hover {
    color: #fff;
    background: var(--accent-primary);
    text-decoration: none;
  }
`;

const MarkdownRenderer = ({
  content,
  messageId = 'message',
  onCitationClick = undefined,
}) => {
  const anchorKey = safeCitationAnchorKey(messageId);
  return (
    <MarkdownContainer>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href = '', children, node: _node, ...props }) => {
            const match = href.match(
              new RegExp(`^#rag-citation-${anchorKey}-(\\d+)$`)
            );
            if (match) {
              return (
                <CitationLink
                  {...props}
                  id={href.slice(1)}
                  href={href}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onCitationClick?.(Number(match[1]));
                  }}
                  aria-label={`查看第 ${match[1]} 条证据`}
                >
                  [{match[1]}]
                </CitationLink>
              );
            }
            return (
              <a {...props} href={href}>
                {children}
              </a>
            );
          },
        }}
      >
        {linkCitationMarkers(content, messageId)}
      </ReactMarkdown>
    </MarkdownContainer>
  );
};

export default MarkdownRenderer;
