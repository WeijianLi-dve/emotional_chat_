# 使用 SQLite3 兼容性模块（处理 Mac Python 3.10 兼容性问题）
from backend.utils.sqlite_compat import setup_sqlite3
setup_sqlite3()

import chromadb
from chromadb.config import Settings
import uuid
import os
from typing import List, Dict, Any, Optional
from config import Config
import logging

logger = logging.getLogger(__name__)

class VectorStore:
    def __init__(self):
        # 禁用遥测
        settings = Settings(
            anonymized_telemetry=False,
            allow_reset=True
        )
        
        db_path = Config.CHROMA_PERSIST_DIRECTORY
        self.client = chromadb.PersistentClient(
            path=db_path,
            settings=settings
        )
        # 不使用自定义嵌入器，使用ChromaDB默认的嵌入函数
        self.embedder = None  # ChromaDB会自动使用默认嵌入
        
        # 使用默认嵌入函数，设置较长的超时时间
        from chromadb.utils import embedding_functions
        # 创建默认嵌入函数，增加超时时间
        default_ef = embedding_functions.DefaultEmbeddingFunction()
        
        # 创建集合，使用自定义嵌入函数
        try:
            self.conversation_collection = self.client.get_or_create_collection(
                name="conversations",
                embedding_function=default_ef,
                metadata={"hnsw:space": "cosine"}
            )
            
            self.knowledge_collection = self.client.get_or_create_collection(
                name="knowledge",
                embedding_function=default_ef,
                metadata={"hnsw:space": "cosine"}
            )
            
            self.emotion_collection = self.client.get_or_create_collection(
                name="emotions",
                embedding_function=default_ef,
                metadata={"hnsw:space": "cosine"}
            )
        except Exception as e:
            logger.error(f"创建 ChromaDB 集合失败: {e}")
            raise
    
    def add_conversation(
        self,
        session_id: str,
        user_id: str,
        message: str,
        response: str,
        emotion: str = None,
    ):
        """存储对话记录"""
        if not user_id:
            raise ValueError("user_id is required for conversation ownership")
        conversation_text = f"用户: {message}\n助手: {response}"
        if emotion:
            conversation_text += f"\n情感: {emotion}"
        
        doc_id = f"{session_id}_{uuid.uuid4().hex[:8]}"
        
        self.conversation_collection.add(
            documents=[conversation_text],
            metadatas=[{
                "session_id": session_id,
                "user_id": user_id,
                "emotion": emotion or "neutral",
                "timestamp": str(uuid.uuid4().time_low)
            }],
            ids=[doc_id]
        )
    
    def search_similar_conversations(
        self,
        query: str,
        user_id: str,
        session_id: str = None,
        n_results: int = 5,
    ):
        """Search only conversations owned by the requesting user."""
        if not user_id:
            raise ValueError("user_id is required for conversation retrieval")
        clauses = [{"user_id": user_id}]
        if session_id:
            clauses.append({"session_id": session_id})
        where = clauses[0] if len(clauses) == 1 else {"$and": clauses}
        results = self.conversation_collection.query(
            query_texts=[query],
            n_results=n_results,
            where=where,
        )
        return results
    
    def add_knowledge(self, text: str, category: str = "general", metadata: Dict = None):
        """添加知识库内容"""
        doc_id = uuid.uuid4().hex
        self.knowledge_collection.add(
            documents=[text],
            metadatas=[{
                "category": category,
                **(metadata or {})
            }],
            ids=[doc_id]
        )
    
    def search_knowledge(self, query: str, category: str = None, n_results: int = 3):
        """搜索知识库"""
        where_clause = {"category": category} if category else None
        results = self.knowledge_collection.query(
            query_texts=[query],
            n_results=n_results,
            where=where_clause
        )
        return results
    
    def add_emotion_example(self, text: str, emotion: str, intensity: float):
        """添加情感示例"""
        doc_id = uuid.uuid4().hex
        self.emotion_collection.add(
            documents=[text],
            metadatas=[{
                "emotion": emotion,
                "intensity": intensity
            }],
            ids=[doc_id]
        )
    
    def search_emotion_patterns(self, query: str, emotion: str = None, n_results: int = 3):
        """搜索情感模式"""
        where_clause = {"emotion": emotion} if emotion else None
        results = self.emotion_collection.query(
            query_texts=[query],
            n_results=n_results,
            where=where_clause
        )
        return results
    
    def get_session_history(self, session_id: str, limit: int = 10):
        """获取会话历史"""
        results = self.conversation_collection.get(
            where={"session_id": session_id},
            limit=limit
        )
        return results

    def delete_sessions(self, session_ids: List[str], user_id: str) -> int:
        """Delete indexed conversation vectors for the supplied sessions."""
        if not user_id:
            raise ValueError("user_id is required for conversation deletion")
        deleted = 0
        for session_id in session_ids:
            try:
                existing = self.conversation_collection.get(
                    where={
                        "$and": [
                            {"session_id": session_id},
                            {"user_id": user_id},
                        ]
                    }
                )
                ids = list(existing.get("ids") or [])
                if ids:
                    self.conversation_collection.delete(ids=ids)
                    deleted += len(ids)
            except Exception as exc:
                logger.warning("删除会话向量失败: %s", exc)
        return deleted
