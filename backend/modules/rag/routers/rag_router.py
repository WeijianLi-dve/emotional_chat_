#!/usr/bin/env python3
"""
RAG路由
提供知识库管理和问答的API接口
"""

from fastapi import APIRouter, HTTPException, UploadFile, File, Form, Request
from pydantic.v1 import BaseModel, Field
from typing import List, Dict, Any, Optional
import asyncio
import os
import tempfile
from pathlib import Path

from backend.auth.access import get_current_user, require_roles
from ..services.rag_service import RAGService, RAGIntegrationService
from ..core.knowledge_base import KnowledgeBaseManager, PsychologyKnowledgeLoader
from ..core.governance import RAGAccessContext
from backend.logging_config import get_logger
from config import Config

logger = get_logger(__name__)

# 创建路由
router = APIRouter(prefix="/api/rag", tags=["RAG知识库"])

# 全局服务实例
_kb_manager = None
_rag_service = None
_integration_service = None


def get_kb_manager() -> KnowledgeBaseManager:
    """获取知识库管理器实例"""
    global _kb_manager
    if _kb_manager is None:
        _kb_manager = KnowledgeBaseManager()
    return _kb_manager


def get_rag_service() -> RAGService:
    """获取RAG服务实例"""
    global _rag_service
    if _rag_service is None:
        _rag_service = RAGService(get_kb_manager())
    return _rag_service


def get_integration_service() -> RAGIntegrationService:
    """获取RAG集成服务实例"""
    global _integration_service
    if _integration_service is None:
        _integration_service = RAGIntegrationService(get_rag_service())
    return _integration_service


def _access_context(request: Request) -> RAGAccessContext:
    user = get_current_user(request)
    return RAGAccessContext(
        user_id=user["user_id"],
        role=user.get("role", "user"),
    )


# ========== 请求模型 ==========

class AskRequest(BaseModel):
    """问答请求"""
    question: str
    search_k: int = 3
    
    class Config:
        json_schema_extra = {
            "example": {
                "question": "我最近总是失眠，怎么办？",
                "search_k": 3
            }
        }


class AskWithContextRequest(BaseModel):
    """带上下文的问答请求"""
    question: str
    conversation_history: Optional[List[Dict[str, str]]] = None
    user_emotion: Optional[str] = None
    search_k: int = 3
    
    class Config:
        json_schema_extra = {
            "example": {
                "question": "有什么具体的方法可以帮助我入睡吗？",
                "conversation_history": [
                    {"role": "user", "content": "我最近压力很大"},
                    {"role": "assistant", "content": "我理解你现在的压力..."}
                ],
                "user_emotion": "焦虑",
                "search_k": 3
            }
        }


class SearchRequest(BaseModel):
    """搜索请求"""
    query: str
    k: int = 3
    
    class Config:
        json_schema_extra = {
            "example": {
                "query": "焦虑应对方法",
                "k": 3
            }
        }


class LoadSampleRequest(BaseModel):
    """加载示例知识请求"""
    overwrite: bool = False
    
    class Config:
        json_schema_extra = {
            "example": {
                "overwrite": False
            }
        }


class KnowledgeReviewRequest(BaseModel):
    """Review, classify, tag, archive, or restore knowledge chunks."""

    document_ids: List[str] = []
    source_ids: List[str] = []
    lifecycle_status: Optional[str] = Field(
        None,
        pattern=r"^(collected|pending_review|approved|rejected|archived)$",
    )
    category: Optional[str] = Field(None, max_length=80)
    tags: Optional[List[str]] = None
    sensitivity: Optional[str] = Field(
        None,
        pattern=r"^(public|internal|private)$",
    )
    review_notes: Optional[str] = Field(None, max_length=2000)


class RagImportRechunkRequest(BaseModel):
    strategy: str = Field(
        "auto",
        pattern=r"^(auto|recursive|sentence|structure|dialogue|small_big|parent_child)$",
    )
    chunk_size: int = Field(500, ge=100, le=2000)
    chunk_overlap: int = Field(50, ge=0, le=300)
    preprocess_whitespace: bool = True
    remove_urls: bool = False


class RagImportCommitRequest(BaseModel):
    reviewed: bool = False
    category: str = Field("uploaded_reference", max_length=80)
    tags: List[str] = []
    sensitivity: str = Field(
        "internal",
        pattern=r"^(public|internal|private)$",
    )


# ========== API端点 ==========

@router.get("/status")
async def get_status(request: Request):
    """
    获取知识库状态
    """
    require_roles(request, "admin", "super_admin")
    try:
        kb_manager = get_kb_manager()
        stats = kb_manager.get_stats()
        governance = get_rag_service().governance_summary()
        
        return {
            "success": True,
            "data": {
                **stats,
                "governance": governance["knowledge"],
                "retrieval_cache": governance["cache"],
                "reranker_requested": governance["reranker_requested"],
                "reranker_active": governance["reranker_active"],
            }
        }
    except Exception as e:
        logger.error(f"获取知识库状态失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/init/sample")
async def init_sample_knowledge(
    http_request: Request,
    request: LoadSampleRequest = None,
):
    """
    初始化示例知识库
    
    加载内置的心理健康知识到向量数据库
    """
    require_roles(http_request, "admin", "super_admin")
    try:
        logger.info("开始初始化示例知识库...")
        
        if request is None:
            request = LoadSampleRequest()
        
        kb_manager = get_kb_manager()
        
        # 如果要覆盖，先删除现有集合
        if request.overwrite:
            try:
                kb_manager.delete_collection()
                logger.info("已删除现有知识库")
            except:
                pass
        
        # 加载示例知识
        loader = PsychologyKnowledgeLoader(kb_manager)
        loader.load_sample_knowledge()
        get_rag_service().invalidate_cache()
        
        # 获取统计信息
        stats = kb_manager.get_stats()
        
        return {
            "success": True,
            "message": "示例知识库初始化成功",
            "data": stats
        }
    except Exception as e:
        logger.error(f"初始化示例知识库失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/init/knowledge-base")
async def init_knowledge_base_structure(
    http_request: Request,
    request: LoadSampleRequest = None,
):
    """
    从标准知识库结构初始化知识库
    
    加载knowledge_base目录下的分类知识文档
    """
    require_roles(http_request, "admin", "super_admin")
    try:
        logger.info("开始从知识库结构初始化...")
        
        if request is None:
            request = LoadSampleRequest()
        
        kb_manager = get_kb_manager()
        
        # 如果要覆盖，先删除现有集合
        if request.overwrite:
            try:
                kb_manager.delete_collection()
                logger.info("已删除现有知识库")
            except:
                pass
        
        # 从知识库结构加载知识
        loader = PsychologyKnowledgeLoader(kb_manager)
        loader.load_from_knowledge_base_structure()
        get_rag_service().invalidate_cache()
        
        # 获取统计信息
        stats = kb_manager.get_stats()
        
        return {
            "success": True,
            "message": "知识库结构初始化成功",
            "data": stats
        }
    except Exception as e:
        logger.error(f"从知识库结构初始化失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/upload/pdf")
async def upload_pdf(
    request: Request,
    file: UploadFile = File(...),
    strategy: str = Form("auto"),
    chunk_size: int = Form(500),
    chunk_overlap: int = Form(50),
    preprocess_whitespace: bool = Form(True),
    remove_urls: bool = Form(False),
):
    """OCR and stage a PDF; no vector data is written until explicit commit."""
    user = require_roles(request, "admin", "super_admin")
    try:
        filename = file.filename or ""
        logger.info(f"收到PDF上传请求: {filename}")
        
        # 验证文件类型
        if not filename.lower().endswith('.pdf'):
            raise HTTPException(status_code=400, detail="只支持PDF文件")
        
        max_bytes = max(1, int(getattr(Config, "RAG_MAX_UPLOAD_MB", 20))) * 1024 * 1024
        content = await file.read(max_bytes + 1)
        if len(content) > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"PDF 大小不能超过 {getattr(Config, 'RAG_MAX_UPLOAD_MB', 20)} MB",
            )
        if not content.startswith(b"%PDF-"):
            raise HTTPException(status_code=400, detail="文件内容不是有效的 PDF")

        # 保存临时文件
        with tempfile.NamedTemporaryFile(delete=False, suffix='.pdf') as tmp_file:
            tmp_file.write(content)
            tmp_path = tmp_file.name
        
        try:
            result = await asyncio.to_thread(
                get_rag_service().import_service.create_import,
                Path(tmp_path),
                filename=filename,
                settings={
                    "strategy": strategy,
                    "chunk_size": chunk_size,
                    "chunk_overlap": chunk_overlap,
                    "preprocess_whitespace": preprocess_whitespace,
                    "remove_urls": remove_urls,
                },
                created_by=user["user_id"],
            )
            return {
                "success": True,
                "message": "PDF OCR 和切片预览已生成，请核对后确认入库",
                "data": result,
            }
        finally:
            # 清理临时文件
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
        
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as e:
        logger.error(f"上传PDF失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/imports/{import_id}")
async def get_pdf_import(import_id: str, request: Request):
    require_roles(request, "admin", "super_admin")
    try:
        return {
            "success": True,
            "data": get_rag_service().import_service.get_import(import_id),
        }
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/imports/{import_id}/rechunk")
async def rechunk_pdf_import(
    import_id: str,
    payload: RagImportRechunkRequest,
    request: Request,
):
    require_roles(request, "admin", "super_admin")
    try:
        return {
            "success": True,
            "data": await asyncio.to_thread(
                get_rag_service().import_service.rechunk,
                import_id,
                payload.dict(),
            ),
        }
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/imports/{import_id}/commit")
async def commit_pdf_import(
    import_id: str,
    payload: RagImportCommitRequest,
    request: Request,
):
    user = require_roles(request, "admin", "super_admin")
    try:
        result = await asyncio.to_thread(
            get_rag_service().import_service.commit,
            import_id,
            reviewed=payload.reviewed,
            category=payload.category,
            tags=payload.tags,
            sensitivity=payload.sensitivity,
            created_by=user["user_id"],
        )
        get_rag_service().invalidate_cache()
        return {
            "success": True,
            "message": "OCR 和切片核对完成，内容已进入待审核状态",
            "data": result,
        }
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.delete("/imports/{import_id}")
async def cancel_pdf_import(import_id: str, request: Request):
    require_roles(request, "admin", "super_admin")
    try:
        get_rag_service().import_service.cancel(import_id)
        return {"success": True, "message": "导入预览已取消"}
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/ask")
async def ask_question(payload: AskRequest, http_request: Request):
    """
    向知识库提问
    
    基于知识库内容生成专业的心理健康建议
    """
    try:
        logger.info(f"收到问答请求: {payload.question[:50]}...")
        
        rag_service = get_rag_service()
        result = rag_service.ask(
            question=payload.question,
            search_k=payload.search_k,
            access=_access_context(http_request),
        )
        
        return {
            "success": True,
            "data": result
        }
    except Exception as e:
        logger.error(f"问答失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/ask/context")
async def ask_with_context(
    payload: AskWithContextRequest,
    http_request: Request,
):
    """
    结合上下文的问答
    
    考虑对话历史和用户情绪，生成更个性化的回答
    """
    try:
        logger.info(f"收到带上下文的问答请求: {payload.question[:50]}...")
        
        rag_service = get_rag_service()
        result = rag_service.ask_with_context(
            question=payload.question,
            conversation_history=payload.conversation_history,
            user_emotion=payload.user_emotion,
            search_k=payload.search_k,
            access=_access_context(http_request),
        )
        
        return {
            "success": True,
            "data": result
        }
    except Exception as e:
        logger.error(f"带上下文的问答失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/search")
async def search_knowledge(payload: SearchRequest, http_request: Request):
    """
    搜索知识库
    
    只返回相关知识片段，不生成回答
    """
    try:
        logger.info(f"收到搜索请求: {payload.query[:50]}...")
        
        rag_service = get_rag_service()
        retrieval = rag_service.search_knowledge_with_metadata(
            query=payload.query,
            k=payload.k,
            access=_access_context(http_request),
        )
        results = retrieval["results"]
        
        return {
            "success": True,
            "data": {
                "query": payload.query,
                "results": results,
                "count": len(results),
                "retrieval": retrieval["retrieval"],
            }
        }
    except Exception as e:
        logger.error(f"搜索失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/governance/status")
async def get_governance_status(request: Request):
    """Return lifecycle, access, reranker, and retrieval-cache diagnostics."""
    require_roles(request, "admin", "super_admin")
    return {
        "success": True,
        "data": get_rag_service().governance_summary(),
    }


@router.get("/documents")
async def list_knowledge_documents(
    request: Request,
    lifecycle_status: Optional[str] = None,
    category: Optional[str] = None,
    source_id: Optional[str] = None,
    limit: int = 200,
):
    require_roles(request, "admin", "super_admin")
    documents = get_rag_service().list_knowledge_documents(
        status=lifecycle_status,
        category=category,
        source_id=source_id,
        limit=max(1, min(limit, 500)),
    )
    return {"success": True, "documents": documents, "total": len(documents)}


@router.post("/documents/review")
async def review_knowledge_documents(
    payload: KnowledgeReviewRequest,
    request: Request,
):
    """Move knowledge through classification, approval, rejection, and archive."""
    user = require_roles(request, "admin", "super_admin")
    if payload.lifecycle_status in {"approved", "rejected"} and user.get(
        "role"
    ) != "super_admin":
        raise HTTPException(status_code=403, detail="最终审核需要超级管理员权限")
    if not payload.document_ids and not payload.source_ids:
        raise HTTPException(
            status_code=422,
            detail="至少提供 document_ids 或 source_ids",
        )
    try:
        updated = get_rag_service().review_knowledge_documents(
            document_ids=payload.document_ids,
            source_ids=payload.source_ids,
            status=payload.lifecycle_status,
            category=payload.category,
            tags=payload.tags,
            sensitivity=payload.sensitivity,
            review_notes=payload.review_notes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {
        "success": True,
        "updated_chunks": updated,
        "message": "知识生命周期状态已更新",
    }


@router.post("/governance/backfill")
async def backfill_governance_metadata(request: Request):
    require_roles(request, "super_admin")
    updated = get_rag_service().backfill_governance()
    return {
        "success": True,
        "updated_chunks": updated,
        "message": "知识治理元数据已补齐",
    }


@router.post("/governance/sync-sources")
async def sync_content_sources(request: Request):
    """Register all indexed sources and enrich their provenance metadata."""
    user = require_roles(request, "super_admin")
    result = get_rag_service().sync_content_sources(
        created_by=user["user_id"]
    )
    return {
        "success": True,
        **result,
        "message": "知识索引来源已同步登记",
    }


@router.post("/documents/clean-dirty")
async def clean_dirty_knowledge(request: Request):
    """Physically remove empty, symbolic, page-number-only, and tiny chunks."""
    require_roles(request, "super_admin")
    result = get_rag_service().purge_dirty_documents()
    return {
        "success": True,
        **result,
        "message": "脏知识块已清理",
    }


@router.delete("/reset")
async def reset_knowledge_base(request: Request):
    """
    重置知识库
    
    删除所有向量数据（谨慎使用）
    """
    require_roles(request, "super_admin")
    try:
        logger.warning("收到重置知识库请求")
        
        kb_manager = get_kb_manager()
        kb_manager.delete_collection()
        
        # 重置全局实例
        global _kb_manager, _rag_service, _integration_service
        _kb_manager = None
        _rag_service = None
        _integration_service = None
        
        return {
            "success": True,
            "message": "知识库已重置"
        }
    except Exception as e:
        logger.error(f"重置知识库失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/test")
async def test_rag(request: Request):
    """
    测试RAG功能
    
    运行一个简单的测试查询
    """
    require_roles(request, "admin", "super_admin")
    try:
        logger.info("执行RAG测试")
        
        rag_service = get_rag_service()
        
        # 检查知识库是否可用
        if not rag_service.is_knowledge_available():
            return {
                "success": False,
                "message": "知识库未初始化或为空",
                "suggestion": "请先调用 POST /api/rag/init/sample 初始化示例知识库"
            }
        
        # 执行测试查询
        test_question = "我最近总是失眠，怎么办？"
        result = rag_service.ask(test_question, search_k=2)
        
        return {
            "success": True,
            "message": "RAG功能测试成功",
            "test_question": test_question,
            "test_result": {
                "answer_preview": result["answer"][:200] + "...",
                "knowledge_count": result["knowledge_count"],
                "has_sources": len(result["sources"]) > 0
            }
        }
    except Exception as e:
        logger.error(f"RAG测试失败: {e}")
        return {
            "success": False,
            "message": f"RAG测试失败: {str(e)}",
            "suggestion": "请检查知识库是否正确初始化"
        }


@router.get("/examples")
async def get_examples():
    """
    获取示例问题
    
    返回一些可以测试的示例问题
    """
    examples = [
        {
            "category": "睡眠问题",
            "questions": [
                "我最近总是失眠，怎么办？",
                "有什么方法可以帮助我快速入睡？",
                "睡眠质量差，白天很疲劳怎么办？"
            ]
        },
        {
            "category": "焦虑应对",
            "questions": [
                "我经常感到焦虑不安，有什么缓解方法吗？",
                "面对考试压力很焦虑，怎么调整？",
                "如何进行深呼吸来缓解焦虑？"
            ]
        },
        {
            "category": "压力管理",
            "questions": [
                "工作压力太大，感觉喘不过气来",
                "有什么放松身心的练习吗？",
                "如何练习正念冥想？"
            ]
        },
        {
            "category": "情绪调节",
            "questions": [
                "情绪低落时怎么办？",
                "如何培养积极的心态？",
                "怎样建立心理韧性？"
            ]
        }
    ]
    
    return {
        "success": True,
        "data": {
            "examples": examples,
            "usage": "选择任一问题，使用 POST /api/rag/ask 接口测试"
        }
    }


# 导出路由
__all__ = ["router"]

